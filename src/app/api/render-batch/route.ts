import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { getAvailableClipQuota, isSaasBillingEnabled } from "@/lib/billing";
import {
  addExportRecord,
  getBillingState,
  getVideoSource,
  RENDERS_DIR,
  reserveCredit,
  setFileOwner,
  WORKSPACE_DIR,
} from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import type { ExportedClipRecord } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const batchSchema = z.object({
  sourceId: z.string().min(1),
  brollSourceId: z.string().optional(),
  cropMode: z.enum(["blur", "crop", "split"]).default("blur"),
  focusXPercent: z.number().min(10).max(90).default(50),
  removeSilences: z.boolean().default(false),
  silences: z
    .array(
      z.object({
        start: z.number(),
        end: z.number(),
        duration: z.number().optional(),
      })
    )
    .optional()
    .default([]),
  watermarkText: z.string().max(60).optional().default(""),
  campaignId: z.string().optional(),
  cues: z.array(
    z.object({
      id: z.string(),
      start: z.number(),
      end: z.number(),
      text: z.string(),
      words: z
        .array(
          z.object({
            word: z.string(),
            start: z.number(),
            end: z.number(),
            emphasis: z.boolean().optional(),
          })
        )
        .optional()
        .default([]),
    })
  ),
  style: z.object({
    presetId: z.string(),
    fontFamily: z.string().max(60).regex(/^[A-Za-z0-9 _-]+$/),
    fontSize: z.number().min(28).max(120),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
    highlightColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
    outlineColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
    backgroundEnabled: z.boolean(),
    backgroundColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
    uppercase: z.boolean(),
    popScale: z.boolean(),
    xPercent: z.number().min(10).max(90),
    yPercent: z.number().min(10).max(90),
  }),
  clips: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        startTime: z.number().min(0),
        endTime: z.number().min(0.5),
        hookText: z.string().max(90).optional().default(""),
      })
    )
    .min(1)
    .max(10),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid batch render payload." },
        { status: 400 }
      );
    }

    let billing = getBillingState(userId);
    const quota = getAvailableClipQuota(billing);

    if (!quota.isUnlimited && quota.totalRemaining < parsed.data.clips.length) {
      return NextResponse.json(
        {
          error: `Batch requires ${parsed.data.clips.length} clips, but you have ${quota.totalRemaining} remaining.`,
          code: "OUT_OF_CREDITS",
          billing,
        },
        { status: 402 }
      );
    }

    const source = getVideoSource(parsed.data.sourceId, userId);
    if (!source || !fs.existsSync(source.filePath)) {
      return NextResponse.json({ error: "Source video file not found." }, { status: 404 });
    }

    const brollSource = parsed.data.brollSourceId
      ? getVideoSource(parsed.data.brollSourceId, userId)
      : undefined;

    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const exported: ExportedClipRecord[] = [];

    for (const item of parsed.data.clips) {
      if (item.endTime <= item.startTime + 0.4) continue;
      if (source.duration > 0 && item.startTime >= source.duration) continue;

      const exportId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const outputFile = `${exportId}.mp4`;
      const outputPath = path.join(RENDERS_DIR, outputFile);
      const payloadPath = path.join(WORKSPACE_DIR, `${exportId}_payload.json`);

      const effectiveWatermark =
        parsed.data.watermarkText.trim() ||
        (isSaasBillingEnabled() && billing.plan === "free" && billing.creditsBalance === 0
          ? "Made with ClipRewards Studio"
          : "");

      fs.writeFileSync(
        payloadPath,
        JSON.stringify(
          {
            inputPath: source.filePath,
            outputPath,
            startTime: item.startTime,
            endTime: item.endTime,
            cues: parsed.data.cues,
            style: parsed.data.style,
            hookText: item.hookText,
            watermarkText: effectiveWatermark,
            cropMode: parsed.data.cropMode,
            focusXPercent: parsed.data.focusXPercent,
            brollPath: brollSource?.filePath || "",
            removeSilences: parsed.data.removeSilences,
            silences: parsed.data.silences,
          },
          null,
          2
        ),
        "utf-8"
      );

      const reservation = reserveCredit(userId, item.title);
      if (!reservation) {
        fs.unlinkSync(payloadPath);
        break;
      }

      let succeeded = false;
      try {
        const rendered = await runWorker<{
          outputPath: string;
          duration: number;
          sizeBytes: number;
        }>(["render", "--payload", payloadPath], 300_000);

        succeeded = true;
        billing = reservation.billing;

        const record: ExportedClipRecord = {
          id: exportId,
          userId,
          sourceId: source.id,
          title: item.title,
          startTime: item.startTime,
          endTime: item.endTime,
          duration: rendered.duration,
          downloadUrl: `/api/media/${encodeURIComponent(outputFile)}?bucket=renders&download=1`,
          campaignId: parsed.data.campaignId,
          cropMode: parsed.data.cropMode,
          createdAt: new Date().toISOString(),
          sizeBytes: rendered.sizeBytes,
        };
        addExportRecord(record);
        setFileOwner(outputFile, userId);
        exported.push(record);
      } finally {
        if (!succeeded) reservation.refund();
        if (fs.existsSync(payloadPath)) {
          fs.unlinkSync(payloadPath);
        }
      }
    }

    return NextResponse.json({
      exported,
      billing,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Batch export failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

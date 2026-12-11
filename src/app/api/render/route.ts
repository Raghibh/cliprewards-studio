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

const wordSchema = z.object({
  word: z.string(),
  start: z.number(),
  end: z.number(),
  emphasis: z.boolean().optional(),
});

const cueSchema = z.object({
  id: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string(),
  words: z.array(wordSchema).optional().default([]),
});

const renderSchema = z.object({
  sourceId: z.string().min(1),
  brollSourceId: z.string().optional(),
  title: z.string().min(1).max(120).default("Vertical Clip"),
  startTime: z.number().min(0),
  endTime: z.number().min(0.5),
  cues: z.array(cueSchema),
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
  hookText: z.string().max(90).optional().default(""),
  watermarkText: z.string().max(60).optional().default(""),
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
  campaignId: z.string().optional(),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = renderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid render parameters." },
        { status: 400 }
      );
    }

    const billing = getBillingState(userId);
    const quota = getAvailableClipQuota(billing);
    if (!quota.canExport) {
      return NextResponse.json(
        {
          error:
            "You have used all 10 free starter clips & credits. Buy a credit pack or subscribe to continue exporting.",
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

    if (source.duration > 0 && parsed.data.startTime >= source.duration) {
      return NextResponse.json({ error: "The clip starts after the video ends." }, { status: 400 });
    }

    if (parsed.data.endTime <= parsed.data.startTime + 0.4) {
      return NextResponse.json(
        { error: "Clip duration must be at least 0.5 seconds." },
        { status: 400 }
      );
    }

    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const exportId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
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
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          cues: parsed.data.cues,
          style: parsed.data.style,
          hookText: parsed.data.hookText,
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

    const reservation = reserveCredit(userId, parsed.data.title);
    if (!reservation) {
      fs.unlinkSync(payloadPath);
      return NextResponse.json({ error: "You have no credits left.", code: "OUT_OF_CREDITS" }, { status: 402 });
    }

    let succeeded = false;
    try {
      const rendered = await runWorker<{
        outputPath: string;
        duration: number;
        sizeBytes: number;
      }>(["render", "--payload", payloadPath], 300_000);

      succeeded = true;

      const record: ExportedClipRecord = {
        id: exportId,
        userId,
        sourceId: source.id,
        title: parsed.data.title,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        duration: rendered.duration,
        downloadUrl: `/api/media/${encodeURIComponent(outputFile)}?bucket=renders&download=1`,
        campaignId: parsed.data.campaignId,
        cropMode: parsed.data.cropMode,
        createdAt: new Date().toISOString(),
        sizeBytes: rendered.sizeBytes,
      };
      addExportRecord(record);
      setFileOwner(outputFile, userId);

      return NextResponse.json({
        exportRecord: record,
        previewUrl: `/api/media/${encodeURIComponent(outputFile)}?bucket=renders`,
        billing: reservation.billing,
      });
    } finally {
      if (!succeeded) reservation.refund();
      if (fs.existsSync(payloadPath)) {
        fs.unlinkSync(payloadPath);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Clip render failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

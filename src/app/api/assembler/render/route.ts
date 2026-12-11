import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { getAvailableClipQuota } from "@/lib/billing";
import {
  addExportRecord,
  getBillingState,
  RENDERS_DIR,
  reserveCredit,
  setFileOwner,
  WORKSPACE_DIR,
} from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import { resolveUpload } from "@/lib/media";
import type { ExportedClipRecord } from "@/lib/types";
import { runAssemblerWorker } from "@/lib/worker";

export const runtime = "nodejs";

const assembleSchema = z.object({
  title: z.string().min(1).max(120).default("AI Assembled Video"),
  aspect: z.enum(["9:16", "16:9"]).default("9:16"),
  crossfadeSec: z.number().min(0).max(1.5).default(0.35),
  clips: z
    .array(
      z.object({
        path: z.string().min(1),
        kind: z.enum(["video", "image"]),
        duration: z.number().min(1).max(600).optional(),
      })
    )
    .min(1, "Add at least one video clip or image to assemble."),
  voiceoverPath: z.string().optional().default(""),
  musicPath: z.string().optional().default(""),
  musicVolume: z.number().min(0.02).max(0.8).default(0.22),
  ducking: z.boolean().default(true),
  hookText: z.string().max(90).optional().default(""),
  watermarkText: z.string().max(60).optional().default(""),
  cues: z
    .array(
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
    )
    .default([]),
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
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = assembleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid assemble payload." },
        { status: 400 }
      );
    }

    const billing = getBillingState(userId);
    const quota = getAvailableClipQuota(billing);
    if (!quota.canExport) {
      return NextResponse.json(
        {
          error:
            "You have used all 10 free starter clips & credits. Buy credits or subscribe to keep exporting.",
          code: "OUT_OF_CREDITS",
          billing,
        },
        { status: 402 }
      );
    }

    let clips, voiceoverPath, musicPath;
    try {
      clips = parsed.data.clips.map((c) => ({ ...c, path: resolveUpload(c.path, userId) }));
      voiceoverPath = parsed.data.voiceoverPath ? resolveUpload(parsed.data.voiceoverPath, userId) : "";
      musicPath = parsed.data.musicPath ? resolveUpload(parsed.data.musicPath, userId) : "";
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }

    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const exportId = `asm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outputFile = `${exportId}.mp4`;
    const outputPath = path.join(RENDERS_DIR, outputFile);
    const payloadPath = path.join(WORKSPACE_DIR, `${exportId}_payload.json`);

    fs.writeFileSync(
      payloadPath,
      JSON.stringify(
        {
          clips,
          voiceoverPath,
          musicPath,
          musicVolume: parsed.data.musicVolume,
          ducking: parsed.data.ducking,
          crossfadeSec: parsed.data.crossfadeSec,
          aspect: parsed.data.aspect,
          cues: parsed.data.cues,
          style: parsed.data.style,
          hookText: parsed.data.hookText,
          watermarkText: parsed.data.watermarkText,
          outputPath,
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
      const assembled = await runAssemblerWorker<{
        outputPath: string;
        duration: number;
        width: number;
        height: number;
        sizeBytes: number;
      }>(["assemble", "--payload", payloadPath], 600_000);

      succeeded = true;

      const record: ExportedClipRecord = {
        id: exportId,
        userId,
        sourceId: "ai_assembler",
        title: `${parsed.data.title} (${parsed.data.aspect})`,
        startTime: 0,
        endTime: assembled.duration,
        duration: assembled.duration,
        downloadUrl: `/api/media/${encodeURIComponent(outputFile)}?bucket=renders&download=1`,
        createdAt: new Date().toISOString(),
        sizeBytes: assembled.sizeBytes,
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
    const message = err instanceof Error ? err.message : "Assembly failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { UPLOADS_DIR, WORKSPACE_DIR } from "@/lib/store";
import type { CaptionCue } from "@/lib/types";
import { runAssemblerWorker } from "@/lib/worker";

export const runtime = "nodejs";

const ttsSchema = z.object({
  text: z.string().min(3, "Script must be at least 3 characters.").max(12000),
  voice: z.string().min(3).default("en-US-AndrewMultilingualNeural"),
  speed: z.number().min(0.8).max(1.4).default(1.05),
});

export async function POST(request: Request) {
  let scriptTmp = "";
  try {
    const body = await request.json();
    const parsed = ttsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid TTS request." },
        { status: 400 }
      );
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.mkdirSync(WORKSPACE_DIR, { recursive: true });

    const id = `vo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outFile = `${id}.mp3`;
    const outPath = path.join(UPLOADS_DIR, outFile);
    scriptTmp = path.join(WORKSPACE_DIR, `${id}_script.txt`);
    fs.writeFileSync(scriptTmp, parsed.data.text, "utf-8");

    const result = await runAssemblerWorker<{
      outputPath: string;
      duration: number;
      voice: string;
      speed: number;
      wordCount: number;
      cues: CaptionCue[];
    }>([
      "tts",
      "--text-file",
      scriptTmp,
      "--voice",
      parsed.data.voice,
      "--speed",
      String(parsed.data.speed),
      "--output",
      outPath,
    ]);

    return NextResponse.json({
      voiceoverId: id,
      filePath: outFile,
      audioUrl: `/api/media/${encodeURIComponent(outFile)}?bucket=uploads`,
      duration: result.duration,
      wordCount: result.wordCount,
      cues: result.cues,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Voiceover generation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (scriptTmp && fs.existsSync(scriptTmp)) {
      fs.unlinkSync(scriptTmp);
    }
  }
}

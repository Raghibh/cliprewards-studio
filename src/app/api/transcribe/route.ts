import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { z } from "zod";
import { getVideoSource } from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import type { CaptionCue, ViralHookCandidate } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const transcribeSchema = z.object({
  sourceId: z.string().min(1),
  mode: z.enum(["auto", "local", "openai"]).default("auto"),
  whisperModel: z.enum(["tiny", "base", "small"]).default("base"),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = transcribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid transcription payload." },
        { status: 400 }
      );
    }

    const source = getVideoSource(parsed.data.sourceId, userId);
    if (!source) {
      return NextResponse.json({ error: "Video source not found." }, { status: 404 });
    }

    const result = await runWorker<{
      engine: string;
      duration: number;
      cues: CaptionCue[];
      hooks: ViralHookCandidate[];
    }>(
      [
        "transcribe",
        "--input",
        source.filePath,
        "--mode",
        parsed.data.mode,
        "--whisper-model",
        parsed.data.whisperModel,
      ],
      600_000
    );

    return NextResponse.json({
      engine: result.engine,
      duration: result.duration,
      cues: result.cues,
      hooks: result.hooks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcription failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

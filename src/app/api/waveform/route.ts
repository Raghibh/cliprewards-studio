import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { z } from "zod";
import { getVideoSource } from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import type { SilenceSegment } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const waveformSchema = z.object({
  sourceId: z.string().min(1),
  minSilence: z.number().min(0.25).max(3.0).default(0.6),
  bins: z.number().min(40).max(240).default(120),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = waveformSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid waveform request." }, { status: 400 });
    }

    const source = getVideoSource(parsed.data.sourceId, userId);
    if (!source) {
      return NextResponse.json({ error: "Video source not found." }, { status: 404 });
    }

    const result = await runWorker<{
      peaks: number[];
      silences: SilenceSegment[];
      duration: number;
    }>([
      "waveform",
      "--input",
      source.filePath,
      "--bins",
      String(parsed.data.bins),
      "--min-silence",
      String(parsed.data.minSilence),
    ]);

    return NextResponse.json({
      peaks: result.peaks,
      silences: result.silences,
      duration: result.duration,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Waveform analysis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

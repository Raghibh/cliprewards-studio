import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { z } from "zod";
import { getVideoSource } from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const faceTrackSchema = z.object({
  sourceId: z.string().min(1),
  start: z.number().min(0).default(0),
  end: z.number().min(0.5).default(20),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = faceTrackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid face-track request." }, { status: 400 });
    }

    const source = getVideoSource(parsed.data.sourceId, userId);
    if (!source) {
      return NextResponse.json({ error: "Video source not found." }, { status: 404 });
    }

    const result = await runWorker<{
      focusXPercent: number;
      engine: string;
      facesDetected: number;
      note?: string;
    }>([
      "face-track",
      "--input",
      source.filePath,
      "--start",
      String(parsed.data.start),
      "--end",
      String(parsed.data.end),
    ]);

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Face tracking failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

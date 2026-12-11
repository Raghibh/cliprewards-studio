import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import path from "node:path";
import { z } from "zod";
import { addVideoSource, setFileOwner, UPLOADS_DIR } from "@/lib/store";
import { withJobSlot } from "@/lib/limits";
import type { VideoSource } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

function isYouTubeUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && YOUTUBE_HOSTS.has(u.hostname) && !u.port && !u.username;
  } catch {
    return false;
  }
}

const youtubeSchema = z.object({
  url: z
    .string()
    .url()
    .refine(
      isYouTubeUrl,
      "Please enter a valid YouTube URL (youtube.com or youtu.be)."
    ),
});

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  try {
    const body = await request.json();
    const parsed = youtubeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid YouTube URL." },
        { status: 400 }
      );
    }

    const id = `yt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const result = await runWorker<{
      filePath: string;
      title: string;
      channel: string;
      duration: number;
      width: number;
      height: number;
    }>(["download", "--url", parsed.data.url, "--output-dir", UPLOADS_DIR, "--video-id", id]);

    const filename = path.basename(result.filePath);
    const source: VideoSource = {
      id,
      userId,
      kind: "youtube",
      title: result.title || "YouTube Video",
      channel: result.channel || "YouTube Creator",
      sourceUrl: parsed.data.url,
      filePath: result.filePath,
      streamUrl: `/api/media/${encodeURIComponent(filename)}?bucket=uploads`,
      duration: result.duration || 0,
      width: result.width || 1920,
      height: result.height || 1080,
      createdAt: new Date().toISOString(),
    };

    addVideoSource(source);
    setFileOwner(filename, userId);
    return NextResponse.json({ source: { ...source, filePath: filename } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to download YouTube video.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

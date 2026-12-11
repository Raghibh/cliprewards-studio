import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import fs from "node:fs";
import path from "node:path";
import { assertSafeMedia, SAMPLE_FILE } from "@/lib/media";
import { addVideoSource, RENDERS_DIR, setFileOwner, UPLOADS_DIR } from "@/lib/store";
import { cleanOldFiles, uploadTooLarge, withJobSlot } from "@/lib/limits";
import type { VideoSource } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  return withJobSlot(userId, () => handle(request, userId));
}

async function handle(request: Request, userId: string): Promise<Response> {
  const tooLarge = uploadTooLarge(request);
  if (tooLarge) return tooLarge;
  cleanOldFiles([UPLOADS_DIR, RENDERS_DIR], [SAMPLE_FILE]);

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const kindParam = formData.get("kind");
    const kind = kindParam === "broll" ? "broll" : "desktop";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No video file provided." }, { status: 400 });
    }

    const ext = path.extname(file.name) || ".mp4";
    const allowed = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
    if (!allowed.has(ext.toLowerCase())) {
      return NextResponse.json(
        { error: "Unsupported video format. Please upload MP4, MOV, WEBM, or MKV." },
        { status: 400 }
      );
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const id = `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const filename = `${id}${ext.toLowerCase()}`;
    const destPath = path.join(UPLOADS_DIR, filename);

    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(destPath, buffer);
    await assertSafeMedia(destPath);

    const probed = await runWorker<{ duration: number; width: number; height: number }>([
      "probe",
      "--input",
      destPath,
    ]);

    const source: VideoSource = {
      id,
      userId,
      kind,
      title: file.name.replace(/\.[^/.]+$/, ""),
      channel: kind === "broll" ? "Split-Screen B-Roll" : "Desktop Upload",
      filePath: destPath,
      streamUrl: `/api/media/${encodeURIComponent(filename)}?bucket=uploads`,
      duration: probed.duration || 0,
      width: probed.width || 1920,
      height: probed.height || 1080,
      createdAt: new Date().toISOString(),
    };

    addVideoSource(source);
    setFileOwner(filename, userId);
    return NextResponse.json({ source: { ...source, filePath: filename } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import fs from "node:fs";
import path from "node:path";
import { assertSafeMedia, SAMPLE_FILE } from "@/lib/media";
import { RENDERS_DIR, setFileOwner, UPLOADS_DIR } from "@/lib/store";
import { cleanOldFiles, uploadTooLarge, withJobSlot } from "@/lib/limits";
import type { AssemblerAsset } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export const runtime = "nodejs";

const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".aac"]);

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

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }

    const ext = (path.extname(file.name) || "").toLowerCase();
    let kind: AssemblerAsset["kind"];
    if (VIDEO_EXTS.has(ext)) {
      kind = "video";
    } else if (IMAGE_EXTS.has(ext)) {
      kind = "image";
    } else if (AUDIO_EXTS.has(ext)) {
      kind = "audio";
    } else {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Upload MP4/MOV/WEBM videos, PNG/JPG/WEBP images, or MP3/WAV/M4A audio.",
        },
        { status: 400 }
      );
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const id = `asm_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const filename = `${id}${ext}`;
    const destPath = path.join(UPLOADS_DIR, filename);

    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(destPath, buffer);
    await assertSafeMedia(destPath);
    setFileOwner(filename, userId);

    let duration = kind === "image" ? 4.5 : 5.0;
    let width: number | undefined;
    let height: number | undefined;

    if (kind === "video") {
      try {
        const probed = await runWorker<{
          duration: number;
          width: number;
          height: number;
        }>(["probe", "--input", destPath]);
        duration = probed.duration || 5.0;
        width = probed.width;
        height = probed.height;
      } catch {
        // keep defaults
      }
    }

    const asset: AssemblerAsset = {
      id,
      kind,
      name: file.name,
      filePath: filename,
      streamUrl: `/api/media/${encodeURIComponent(filename)}?bucket=uploads`,
      duration,
      width,
      height,
    };

    return NextResponse.json({ asset });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Asset upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

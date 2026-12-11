import fs from "node:fs";
import path from "node:path";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { SAMPLE_FILE } from "@/lib/media";
import { getFileOwner, RENDERS_DIR, UPLOADS_DIR } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const safeName = path.basename(decodeURIComponent(filename));
  const url = new URL(request.url);
  const bucket = url.searchParams.get("bucket") === "renders" ? RENDERS_DIR : UPLOADS_DIR;
  const isDownload = url.searchParams.get("download") === "1";

  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();

  const fullPath = path.join(bucket, safeName);
  const allowed = safeName === SAMPLE_FILE || getFileOwner(safeName) === userId;
  if (!allowed || !fs.existsSync(fullPath)) {
    return new Response("Media not found", { status: 404 });
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const ext = path.extname(safeName).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
  };
  const contentType = mimeMap[ext] || "application/octet-stream";

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Accept-Ranges", "bytes");
  if (isDownload) {
    headers.set("Content-Disposition", `attachment; filename="${safeName}"`);
  }

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? Math.min(fileSize - 1, parseInt(match[2], 10)) : fileSize - 1;
      if (start >= fileSize || end < start) {
        return new Response("Requested range not satisfiable", { status: 416 });
      }
      const chunkSize = end - start + 1;
      headers.set("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      headers.set("Content-Length", String(chunkSize));

      const nodeStream = fs.createReadStream(fullPath, { start, end });
      const webStream = new ReadableStream({
        start(controller) {
          nodeStream.on("data", (chunk) => controller.enqueue(chunk));
          nodeStream.on("end", () => controller.close());
          nodeStream.on("error", (err) => controller.error(err));
        },
        cancel() {
          nodeStream.destroy();
        },
      });
      return new Response(webStream, { status: 206, headers });
    }
  }

  headers.set("Content-Length", String(fileSize));
  const nodeStream = fs.createReadStream(fullPath);
  const webStream = new ReadableStream({
    start(controller) {
      nodeStream.on("data", (chunk) => controller.enqueue(chunk));
      nodeStream.on("end", () => controller.close());
      nodeStream.on("error", (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
  return new Response(webStream, { status: 200, headers });
}

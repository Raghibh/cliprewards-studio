import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getFileOwner, UPLOADS_DIR } from "./store";

export const SAMPLE_FILE = "sample_content_rewards_demo.mp4";

const execFileAsync = promisify(execFile);

/** Container formats we accept. Playlist formats (HLS, concat) can make FFmpeg read other files. */
const SAFE_FORMATS = new Set([
  "mov,mp4,m4a,3gp,3g2,mj2",
  "matroska,webm",
  "mp3",
  "wav",
  "aac",
  "png_pipe",
  "jpeg_pipe",
  "webp_pipe",
  "image2",
]);

/** Turn a client-supplied file name into a path inside the uploads folder, or throw. */
export function resolveUpload(name: string, userId: string): string {
  const fullPath = path.join(UPLOADS_DIR, path.basename(name));
  if (path.basename(name) !== name || !fs.existsSync(fullPath) || !fs.lstatSync(fullPath).isFile() || getFileOwner(name) !== userId) {
    throw new Error("Unknown media file. Please upload it again.");
  }
  return fullPath;
}

/** Check the file's real content, not just its extension. Deletes the file if it is not media. */
export async function assertSafeMedia(filePath: string): Promise<void> {
  let format = "";
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-protocol_whitelist", "file", "-show_entries", "format=format_name", "-of", "csv=p=0", filePath],
      { timeout: 30_000 }
    );
    format = stdout.trim().replace(/^"|"$/g, "");
  } catch {
    format = "";
  }
  if (!SAFE_FORMATS.has(format)) {
    fs.rmSync(filePath, { force: true });
    throw new Error("That file is not a supported video, image or audio file.");
  }
}

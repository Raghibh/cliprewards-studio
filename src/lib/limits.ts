import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

const hits = new Map<string, number[]>();
const running = new Map<string, number>();

/** In-memory limits: enough for one server. Use Redis if you run several. */
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear();
  return recent.length > max;
}

/** Allow each user only a few heavy FFmpeg / Whisper jobs at once. */
export async function withJobSlot(userId: string, job: () => Promise<Response>): Promise<Response> {
  const active = running.get(userId) || 0;
  if (active >= 2) {
    return NextResponse.json(
      { error: "You already have jobs running. Please wait for them to finish." },
      { status: 429 }
    );
  }
  running.set(userId, active + 1);
  try {
    return await job();
  } finally {
    running.set(userId, (running.get(userId) || 1) - 1);
  }
}

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 1024;

/** Reject oversized uploads before the body is read into memory. */
export function uploadTooLarge(request: Request): NextResponse | null {
  const length = Number(request.headers.get("content-length"));
  if (length && length <= MAX_UPLOAD_MB * 1024 * 1024) return null;
  return NextResponse.json(
    { error: `Upload is too large. The limit is ${MAX_UPLOAD_MB} MB.` },
    { status: 413 }
  );
}

/** If RETENTION_DAYS is set, delete uploads and renders older than that. */
export function cleanOldFiles(dirs: string[], keep: string[]): void {
  const days = Number(process.env.RETENTION_DAYS);
  if (!days) return;
  const cutoff = Date.now() - days * 86400_000;
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (!keep.includes(name) && fs.statSync(file).mtimeMs < cutoff) fs.rmSync(file, { force: true });
    }
  }
}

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

import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function GET() {
  let ffmpegOk = false;
  let pythonOk = false;

  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
    ffmpegOk = true;
  } catch {
    ffmpegOk = false;
  }

  try {
    await execFileAsync(process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3"), ["--version"], { timeout: 5000 });
    pythonOk = true;
  } catch {
    pythonOk = false;
  }

  return NextResponse.json({
    ok: true,
    capabilities: {
      ffmpeg: ffmpegOk,
      python: pythonOk,
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    },
  });
}

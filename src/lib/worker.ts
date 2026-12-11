import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3");
const WORKER_SCRIPT = path.join(process.cwd(), "worker", "media_worker.py");
const ASSEMBLER_SCRIPT = path.join(process.cwd(), "worker", "assembler_worker.py");

async function execWorkerScript<T>(
  scriptPath: string,
  args: string[],
  timeoutMs = 300_000
): Promise<T> {
  try {
    const { stdout } = await execFileAsync(PYTHON_BIN, [scriptPath, ...args], {
      timeout: timeoutMs,
      maxBuffer: 25 * 1024 * 1024,
      env: process.env,
    });
    const lines = stdout.trim().split(/\r?\n/);
    const lastJsonLine = lines.reverse().find((l) => l.trim().startsWith("{"));
    if (!lastJsonLine) {
      throw new Error(`Unexpected worker output: ${stdout.slice(0, 300)}`);
    }
    const parsed = JSON.parse(lastJsonLine) as T & { ok?: boolean; error?: string };
    if (parsed.ok === false) {
      throw new Error(parsed.error || "Python worker reported failure.");
    }
    return parsed;
  } catch (err: unknown) {
    if (err && typeof err === "object" && "stdout" in err) {
      const stdout = String((err as { stdout?: string }).stdout || "");
      const maybeJson = stdout
        .trim()
        .split(/\r?\n/)
        .reverse()
        .find((l) => l.trim().startsWith("{"));
      if (maybeJson) {
        try {
          const parsed = JSON.parse(maybeJson) as { error?: string };
          if (parsed.error) {
            throw new Error(parsed.error);
          }
        } catch (inner) {
          if (inner instanceof Error && inner.message) {
            throw inner;
          }
        }
      }
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function runWorker<T>(args: string[], timeoutMs = 300_000): Promise<T> {
  return execWorkerScript<T>(WORKER_SCRIPT, args, timeoutMs);
}

export async function runAssemblerWorker<T>(
  args: string[],
  timeoutMs = 600_000
): Promise<T> {
  return execWorkerScript<T>(ASSEMBLER_SCRIPT, args, timeoutMs);
}

export async function generateSampleDemoVideo(outputPath: string): Promise<void> {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=30:duration=22",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=220:sample_rate=44100:duration=22",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      outputPath,
    ],
    { timeout: 60_000 }
  );
}

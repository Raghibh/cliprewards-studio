import fs from "node:fs";
import path from "node:path";
import { FREE_STARTER_CLIPS } from "./billing";
import type { ExportedClipRecord, UserBillingState, VideoSource } from "./types";

export const WORKSPACE_DIR = path.join(process.cwd(), ".workspace");
export const UPLOADS_DIR = path.join(WORKSPACE_DIR, "uploads");
export const RENDERS_DIR = path.join(WORKSPACE_DIR, "renders");
const DB_PATH = path.join(WORKSPACE_DIR, "db.json");

interface WorkspaceDb {
  billing: UserBillingState;
  sources: VideoSource[];
  exports: ExportedClipRecord[];
}

function ensureDirs(): void {
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(RENDERS_DIR, { recursive: true });
}

function createInitialDb(): WorkspaceDb {
  return {
    billing: {
      userId: "local-creator",
      plan: "free",
      freeClipsRemaining: FREE_STARTER_CLIPS,
      creditsBalance: 0,
      monthlyAllowanceRemaining: 0,
      totalClipsExported: 0,
      subscriptionStatus: "none",
      billingCycle: "none",
      renewalDate: null,
      transactions: [
        {
          id: "tx_welcome",
          type: "free_grant",
          label: `Welcome Starter Grant (${FREE_STARTER_CLIPS} Free Clips)`,
          deltaCredits: FREE_STARTER_CLIPS,
          amountUsd: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    },
    sources: [],
    exports: [],
  };
}

export function readDb(): WorkspaceDb {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, "utf-8");
    return JSON.parse(raw) as WorkspaceDb;
  } catch {
    const fallback = createInitialDb();
    fs.writeFileSync(DB_PATH, JSON.stringify(fallback, null, 2), "utf-8");
    return fallback;
  }
}

export function writeDb(db: WorkspaceDb): void {
  ensureDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

export function getBillingState(): UserBillingState {
  return readDb().billing;
}

export function saveBillingState(billing: UserBillingState): UserBillingState {
  const db = readDb();
  db.billing = billing;
  writeDb(db);
  return billing;
}

export function addVideoSource(source: VideoSource): void {
  const db = readDb();
  db.sources = [source, ...db.sources.filter((s) => s.id !== source.id)].slice(0, 30);
  writeDb(db);
}

export function getVideoSource(id: string): VideoSource | undefined {
  return readDb().sources.find((s) => s.id === id);
}

export function addExportRecord(record: ExportedClipRecord): void {
  const db = readDb();
  db.exports = [record, ...db.exports].slice(0, 50);
  writeDb(db);
}

export function listExports(): ExportedClipRecord[] {
  return readDb().exports;
}

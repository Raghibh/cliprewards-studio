import fs from "node:fs";
import path from "node:path";
import { FREE_STARTER_CLIPS } from "./billing";
import type {
  ExportedClipRecord,
  UserBillingState,
  UserProfile,
  VideoSource,
} from "./types";

export const WORKSPACE_DIR = path.join(process.cwd(), ".workspace");
export const UPLOADS_DIR = path.join(WORKSPACE_DIR, "uploads");
export const RENDERS_DIR = path.join(WORKSPACE_DIR, "renders");
const DB_PATH = path.join(WORKSPACE_DIR, "db.json");

interface WorkspaceDb {
  users: Record<string, UserProfile>;
  billingByUser: Record<string, UserBillingState>;
  sources: VideoSource[];
  exports: ExportedClipRecord[];
  passwords: Record<string, string>;
  fileOwners: Record<string, string>;
}

function ensureDirs(): void {
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(RENDERS_DIR, { recursive: true });
}

export function createInitialBillingForUser(userId: string): UserBillingState {
  return {
    userId,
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
        id: `tx_welcome_${userId}`,
        type: "free_grant",
        label: `Welcome Starter Grant (${FREE_STARTER_CLIPS} Free Clips)`,
        deltaCredits: FREE_STARTER_CLIPS,
        amountUsd: 0,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

function createInitialDb(): WorkspaceDb {
  const defaultId = "demo_creator";
  return {
    users: {
      [defaultId]: {
        id: defaultId,
        email: "demo@cliprewards.studio",
        name: "Demo Clipper",
        createdAt: new Date().toISOString(),
      },
    },
    billingByUser: {
      [defaultId]: createInitialBillingForUser(defaultId),
    },
    sources: [],
    exports: [],
    passwords: {},
    fileOwners: {},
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
    const raw = JSON.parse(fs.readFileSync(DB_PATH, "utf-8")) as Partial<WorkspaceDb> & {
      billing?: UserBillingState;
    };
    // Seamless migration from v1 single-user db.json
    if (!raw.billingByUser) {
      const migrated = createInitialDb();
      if (raw.billing) {
        migrated.billingByUser.demo_creator = {
          ...raw.billing,
          userId: "demo_creator",
        };
      }
      migrated.sources = raw.sources || [];
      migrated.exports = raw.exports || [];
      fs.writeFileSync(DB_PATH, JSON.stringify(migrated, null, 2), "utf-8");
      return migrated;
    }
    return {
      users: raw.users || createInitialDb().users,
      billingByUser: raw.billingByUser,
      sources: raw.sources || [],
      exports: raw.exports || [],
      passwords: raw.passwords || {},
      fileOwners: raw.fileOwners || {},
    };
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

export function getOrCreateUser(
  userId: string,
  email?: string,
  name?: string
): UserProfile {
  const db = readDb();
  if (!db.users[userId]) {
    db.users[userId] = {
      id: userId,
      email: email || `${userId}@cliprewards.local`,
      name: name || (email ? email.split("@")[0] : "Creator"),
      createdAt: new Date().toISOString(),
    };
    if (!db.billingByUser[userId]) {
      db.billingByUser[userId] = createInitialBillingForUser(userId);
    }
    writeDb(db);
  }
  return db.users[userId];
}

export function getBillingState(userId = "demo_creator"): UserBillingState {
  const db = readDb();
  if (!db.billingByUser[userId]) {
    db.billingByUser[userId] = createInitialBillingForUser(userId);
    writeDb(db);
  }
  return db.billingByUser[userId];
}

export function saveBillingState(
  billing: UserBillingState,
  userId = billing.userId || "demo_creator"
): UserBillingState {
  const db = readDb();
  db.billingByUser[userId] = { ...billing, userId };
  writeDb(db);
  return db.billingByUser[userId];
}

export function getPasswordHash(userId: string): string | undefined {
  return readDb().passwords[userId];
}

export function setPasswordHash(userId: string, hash: string): void {
  const db = readDb();
  db.passwords[userId] = hash;
  writeDb(db);
}

export function setFileOwner(fileName: string, userId: string): void {
  const db = readDb();
  db.fileOwners[fileName] = userId;
  writeDb(db);
}

export function getFileOwner(fileName: string): string | undefined {
  return readDb().fileOwners[fileName];
}

/** Keep the newest `max` items for each user. */
function capPerUser<T extends { userId?: string }>(items: T[], max: number): T[] {
  const counts = new Map<string, number>();
  return items.filter((item) => {
    const key = item.userId || "";
    counts.set(key, (counts.get(key) || 0) + 1);
    return counts.get(key)! <= max;
  });
}

export function addVideoSource(source: VideoSource): void {
  const db = readDb();
  const others = db.sources.filter((s) => s.id !== source.id || s.userId !== source.userId);
  db.sources = capPerUser([source, ...others], 40);
  writeDb(db);
}

export function getVideoSource(id: string, userId: string): VideoSource | undefined {
  return readDb().sources.find((s) => s.id === id && s.userId === userId);
}

export function addExportRecord(record: ExportedClipRecord): void {
  const db = readDb();
  db.exports = capPerUser([record, ...db.exports], 80);
  writeDb(db);
}

export function listExports(userId: string): ExportedClipRecord[] {
  return readDb().exports.filter((e) => e.userId === userId);
}

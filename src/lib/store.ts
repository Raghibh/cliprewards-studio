import fs from "node:fs";
import path from "node:path";
import {
  consumeOneClipCredit,
  FREE_STARTER_CLIPS,
  getAvailableClipQuota,
  refillAllowance,
  refundCredit,
} from "./billing";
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
  processedEvents: string[];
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
    processedEvents: [],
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
      processedEvents: raw.processedEvents || [],
    };
  } catch (err) {
    // Stop instead of overwriting: the file may be recoverable.
    throw new Error(`Database file ${DB_PATH} could not be read: ${(err as Error).message}`);
  }
}

export function writeDb(db: WorkspaceDb): void {
  ensureDirs();
  // Write to a temporary file, then swap it in, so a crash cannot leave half a file.
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tmp, DB_PATH);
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

export function getBillingState(userId: string): UserBillingState {
  const db = readDb();
  const current = db.billingByUser[userId];
  const next = current ? refillAllowance(current) : createInitialBillingForUser(userId);
  if (next !== current) {
    db.billingByUser[userId] = next;
    writeDb(db);
  }
  return next;
}

/**
 * Take one credit before the render starts. There is no await here, so two requests
 * in the same Node process cannot spend the same credit.
 */
export function reserveCredit(userId: string, title: string) {
  const before = getBillingState(userId);
  if (!getAvailableClipQuota(before).canExport) return null;
  const after = saveBillingState(consumeOneClipCredit(before, title), userId);
  return {
    billing: after,
    refund: () => saveBillingState(refundCredit(getBillingState(userId), before, after), userId),
  };
}

export function isEventProcessed(eventId: string): boolean {
  return readDb().processedEvents.includes(eventId);
}

export function markEventProcessed(eventId: string): void {
  const db = readDb();
  db.processedEvents = [eventId, ...db.processedEvents].slice(0, 5000);
  writeDb(db);
}

export function findUserByStripeCustomer(customerId: string): string | undefined {
  return Object.entries(readDb().billingByUser).find(([, b]) => b.stripeCustomerId === customerId)?.[0];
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

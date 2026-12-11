import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const COOKIE_NAME = "cliprewards_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;
export const GUEST_USER_ID = "demo_creator";

/** Guest (no password) mode exists only for `npm run dev` on your own machine. */
export const GUEST_ALLOWED = process.env.NODE_ENV !== "production";

let cachedSecret: string | undefined;

/** Uses AUTH_SECRET if it is strong; otherwise creates a random one and keeps it in .workspace. */
function sessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.AUTH_SECRET;
  if (fromEnv && fromEnv.length >= 32 && !fromEnv.includes("change-in-prod")) {
    return (cachedSecret = fromEnv);
  }
  const file = path.join(process.cwd(), ".workspace", "session-secret");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  return (cachedSecret = fs.readFileSync(file, "utf-8").trim());
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function verifyToken(token: string | undefined): string | null {
  const [userId, expires, sig] = (token || "").split(".");
  if (!userId || !expires || !sig || Number(expires) < Date.now() / 1000) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const actual = Buffer.from(sig);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected) ? userId : null;
}

/** The signed-in user, the guest in development, or null. */
export async function getCurrentUserId(): Promise<string | null> {
  const store = await cookies();
  const verified = verifyToken(store.get(COOKIE_NAME)?.value);
  return verified || (GUEST_ALLOWED ? GUEST_USER_ID : null);
}

export function signInRequired() {
  return NextResponse.json(
    { error: "Please sign in to continue.", code: "SIGN_IN_REQUIRED" },
    { status: 401 }
  );
}

export function setSessionCookie(res: NextResponse, userId: string): void {
  const payload = `${userId}.${Math.floor(Date.now() / 1000) + MAX_AGE_SEC}`;
  res.cookies.set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.NEXT_PUBLIC_APP_URL || "").startsWith("https://"),
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.delete(COOKIE_NAME);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  const expected = Buffer.from(hash, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(salt, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export function sanitizeUserIdFromEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
  return `usr_${hash}`;
}

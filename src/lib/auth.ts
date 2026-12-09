import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "cliprewards_session";
const DEFAULT_USER_ID = "demo_creator";
const SESSION_SECRET =
  process.env.AUTH_SECRET || "cliprewards-local-dev-secret-change-in-prod";

function signUserId(userId: string): string {
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(userId)
    .digest("hex")
    .slice(0, 16);
  return `${userId}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token || !token.includes(".")) return null;
  const idx = token.lastIndexOf(".");
  const userId = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = signUserId(userId).split(".").pop();
  if (!userId || sig !== expected) return null;
  return userId;
}

export async function getCurrentUserId(): Promise<string> {
  try {
    const store = await cookies();
    const raw = store.get(COOKIE_NAME)?.value;
    const verified = verifyToken(raw);
    return verified || DEFAULT_USER_ID;
  } catch {
    return DEFAULT_USER_ID;
  }
}

export function createSessionCookieHeader(userId: string): {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    sameSite: "lax";
    path: string;
    maxAge: number;
  };
} {
  return {
    name: COOKIE_NAME,
    value: signUserId(userId),
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    },
  };
}

export function sanitizeUserIdFromEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 12);
  return `usr_${hash}`;
}

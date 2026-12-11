import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearSessionCookie,
  getCurrentUserId,
  hashPassword,
  sanitizeUserIdFromEmail,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { getAvailableClipQuota } from "@/lib/billing";
import { rateLimited } from "@/lib/limits";
import {
  getBillingState,
  getOrCreateUser,
  getPasswordHash,
  listExports,
  setPasswordHash,
} from "@/lib/store";

export const runtime = "nodejs";

const authSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("signin"),
    email: z.string().email("Please enter a valid email address.").max(200),
    password: z.string().min(8, "Password must be at least 8 characters.").max(200),
    name: z.string().min(1).max(60).optional(),
  }),
  z.object({
    action: z.literal("signout"),
  }),
]);

function accountPayload(userId: string, email?: string, name?: string) {
  const user = getOrCreateUser(userId, email, name);
  const billing = getBillingState(userId);
  return { user, billing, quota: getAvailableClipQuota(billing), exports: listExports(userId) };
}

export async function GET() {
  const userId = await getCurrentUserId();
  return NextResponse.json(userId ? accountPayload(userId) : { user: null });
}

export async function POST(request: Request) {
  try {
    const parsed = authSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid account request." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "signout") {
      const res = NextResponse.json({ user: null });
      clearSessionCookie(res);
      return res;
    }

    const { email, password, name } = parsed.data;
    const userId = sanitizeUserIdFromEmail(email);
    if (rateLimited(`signin:${userId}`, 10, 15 * 60_000) || rateLimited("signin:all", 200, 15 * 60_000)) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again in 15 minutes." },
        { status: 429 }
      );
    }

    // A new email creates an account; an existing one needs its password.
    const stored = getPasswordHash(userId);
    if (stored && !verifyPassword(password, stored)) {
      return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
    }
    if (!stored) setPasswordHash(userId, hashPassword(password));

    const res = NextResponse.json(accountPayload(userId, email.trim().toLowerCase(), name));
    setSessionCookie(res, userId);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

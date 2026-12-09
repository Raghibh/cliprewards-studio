import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionCookieHeader,
  getCurrentUserId,
  sanitizeUserIdFromEmail,
} from "@/lib/auth";
import { getAvailableClipQuota } from "@/lib/billing";
import { getBillingState, getOrCreateUser, listExports } from "@/lib/store";

export const runtime = "nodejs";

const authSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("signin"),
    email: z.string().email("Please enter a valid email address."),
    name: z.string().min(1).max(60).optional(),
  }),
  z.object({
    action: z.literal("signout"),
  }),
]);

export async function GET() {
  const userId = await getCurrentUserId();
  const user = getOrCreateUser(userId);
  const billing = getBillingState(userId);
  return NextResponse.json({
    user,
    billing,
    quota: getAvailableClipQuota(billing),
    exports: listExports(userId),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = authSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid account request." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "signout") {
      const demoId = "demo_creator";
      const user = getOrCreateUser(demoId);
      const billing = getBillingState(demoId);
      const res = NextResponse.json({
        user,
        billing,
        quota: getAvailableClipQuota(billing),
        exports: listExports(demoId),
      });
      const cookie = createSessionCookieHeader(demoId);
      res.cookies.set(cookie.name, cookie.value, cookie.options);
      return res;
    }

    const userId = sanitizeUserIdFromEmail(parsed.data.email);
    const user = getOrCreateUser(userId, parsed.data.email, parsed.data.name);
    const billing = getBillingState(userId);
    const res = NextResponse.json({
      user,
      billing,
      quota: getAvailableClipQuota(billing),
      exports: listExports(userId),
    });
    const cookie = createSessionCookieHeader(userId);
    res.cookies.set(cookie.name, cookie.value, cookie.options);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { FREE_STARTER_CLIPS, getAvailableClipQuota, isSaasBillingEnabled, PRICING_CATALOG } from "@/lib/billing";
import { getBillingState, getOrCreateUser, listExports, saveBillingState } from "@/lib/store";

export const runtime = "nodejs";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({
      user: null,
      billing: null,
      catalog: PRICING_CATALOG,
      exports: [],
      billingEnabled: isSaasBillingEnabled(),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    });
  }
  const user = getOrCreateUser(userId);
  const billing = getBillingState(userId);
  const quota = getAvailableClipQuota(billing);
  return NextResponse.json({
    user,
    billing,
    quota,
    catalog: PRICING_CATALOG,
    exports: listExports(userId),
    billingEnabled: isSaasBillingEnabled(),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { action?: string };
    const userId = await getCurrentUserId();
    if (!userId) return signInRequired();
    const current = getBillingState(userId);

    if (body.action === "cancel_subscription") {
      const updated = saveBillingState(
        {
          ...current,
          plan: "free",
          subscriptionStatus: "canceled",
          billingCycle: "none",
          monthlyAllowanceRemaining: 0,
          renewalDate: null,
        },
        userId
      );
      return NextResponse.json({ billing: updated, quota: getAvailableClipQuota(updated) });
    }

    if (body.action === "reset_demo") {
      const updated = saveBillingState(
        {
          ...current,
          plan: "free",
          freeClipsRemaining: FREE_STARTER_CLIPS,
          creditsBalance: 0,
          monthlyAllowanceRemaining: 0,
          subscriptionStatus: "none",
          billingCycle: "none",
          renewalDate: null,
          transactions: [
            {
              id: `tx_reset_${Date.now()}`,
              type: "free_grant",
              label: `Demo Reset (${FREE_STARTER_CLIPS} Free Clips)`,
              deltaCredits: FREE_STARTER_CLIPS,
              amountUsd: 0,
              createdAt: new Date().toISOString(),
            },
          ],
        },
        userId
      );
      return NextResponse.json({ billing: updated, quota: getAvailableClipQuota(updated) });
    }

    return NextResponse.json({ error: "Unsupported billing action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Billing update failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

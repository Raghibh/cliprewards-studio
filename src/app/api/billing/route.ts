import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { getAvailableClipQuota, isSaasBillingEnabled, PRICING_CATALOG } from "@/lib/billing";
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
      const stripeKey = process.env.STRIPE_SECRET_KEY;
      if (stripeKey) {
        if (!current.stripeSubscriptionId) {
          return NextResponse.json(
            { error: "No Stripe subscription is linked to this account. Please contact support." },
            { status: 409 }
          );
        }
        // Stops future charges. Access stays until the paid period ends.
        await new Stripe(stripeKey).subscriptions.update(current.stripeSubscriptionId, {
          cancel_at_period_end: true,
        });
      }
      const updated = saveBillingState(
        stripeKey
          ? { ...current, subscriptionStatus: "canceled" }
          : {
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

    return NextResponse.json({ error: "Unsupported billing action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Billing update failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

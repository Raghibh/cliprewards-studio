import { NextResponse } from "next/server";
import Stripe from "stripe";
import { applyProductPurchase, getProductById, PRICING_CATALOG } from "@/lib/billing";
import {
  findUserByStripeCustomer,
  getBillingState,
  isEventProcessed,
  markEventProcessed,
  saveBillingState,
} from "@/lib/store";

export const runtime = "nodejs";

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  return typeof value === "string" ? value : value?.id;
}

function handleEvent(event: Stripe.Event): void {
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object;
    if (session.payment_status === "unpaid") return;
    const userId = session.metadata?.userId || session.client_reference_id;
    const product = getProductById(session.metadata?.productId || "");
    if (!userId || !product) return;
    const current = getBillingState(userId);
    saveBillingState(
      {
        ...applyProductPurchase(current, product),
        stripeCustomerId: idOf(session.customer) || current.stripeCustomerId,
        stripeSubscriptionId: idOf(session.subscription) || current.stripeSubscriptionId,
      },
      userId
    );
  } else if (event.type === "invoice.paid") {
    const invoice = event.data.object;
    const customerId = idOf(invoice.customer);
    if (invoice.billing_reason !== "subscription_cycle" || !customerId) return;
    const userId = findUserByStripeCustomer(customerId);
    if (!userId) return;
    const current = getBillingState(userId);
    const product = PRICING_CATALOG.find((p) => p.planTier === current.plan);
    if (!product) return;
    const days = product.billingCycle === "yearly" ? 365 : 30;
    saveBillingState(
      {
        ...current,
        subscriptionStatus: "active",
        monthlyAllowanceRemaining: product.monthlyAllowance || 0,
        allowanceResetAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
        renewalDate: new Date(Date.now() + days * 86400_000).toISOString(),
      },
      userId
    );
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object;
    const customerId = idOf(sub.customer);
    const userId = sub.metadata?.userId || (customerId ? findUserByStripeCustomer(customerId) : undefined);
    if (!userId) return;
    const current = getBillingState(userId);
    if (current.stripeSubscriptionId && current.stripeSubscriptionId !== sub.id) return;
    saveBillingState(
      {
        ...current,
        plan: "free",
        subscriptionStatus: "canceled",
        billingCycle: "none",
        monthlyAllowanceRemaining: 0,
        renewalDate: null,
        stripeSubscriptionId: undefined,
      },
      userId
    );
  }
}

export async function POST(request: Request) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripeKey || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook environment variables are not configured." },
      { status: 400 }
    );
  }

  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = new Stripe(stripeKey).webhooks.constructEvent(await request.text(), sig, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid Stripe webhook signature." }, { status: 400 });
  }

  // Stripe may deliver the same event more than once.
  if (!isEventProcessed(event.id)) {
    handleEvent(event);
    markEventProcessed(event.id);
  }
  return NextResponse.json({ received: true });
}

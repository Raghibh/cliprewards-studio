import { NextResponse } from "next/server";
import Stripe from "stripe";
import { applyProductPurchase, getProductById } from "@/lib/billing";
import { getBillingState, saveBillingState } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeKey || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook environment variables are not configured." },
      { status: 400 }
    );
  }

  const stripe = new Stripe(stripeKey);
  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const rawBody = await request.text();
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid Stripe webhook signature.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const productId = session.metadata?.productId;
    const userId = session.metadata?.userId || session.client_reference_id || "demo_creator";
    if (productId) {
      const product = getProductById(productId);
      if (product) {
        const current = getBillingState(userId);
        saveBillingState(
          {
            ...applyProductPurchase(current, product),
            stripeCustomerId:
              typeof session.customer === "string" ? session.customer : current.stripeCustomerId,
          },
          userId
        );
      }
    }
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const userId = sub.metadata?.userId || "demo_creator";
    const current = getBillingState(userId);
    saveBillingState(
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
  }

  return NextResponse.json({ received: true });
}

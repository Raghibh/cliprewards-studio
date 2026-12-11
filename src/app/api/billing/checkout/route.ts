import { NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import { applyProductPurchase, getAvailableClipQuota, getProductById } from "@/lib/billing";
import { getBillingState, saveBillingState } from "@/lib/store";

export const runtime = "nodejs";

const checkoutSchema = z.object({
  productId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid product selection." }, { status: 400 });
    }

    const product = getProductById(parsed.data.productId);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const userId = await getCurrentUserId();
    if (!userId) return signInRequired();
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    if (stripeKey) {
      const stripe = new Stripe(stripeKey);
      const configuredPriceId = product.stripePriceEnv
        ? process.env[product.stripePriceEnv]
        : undefined;

      const mode = product.kind === "subscription" ? "subscription" : "payment";
      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
        ? { price: configuredPriceId, quantity: 1 }
        : {
            price_data: {
              currency: "usd",
              unit_amount: Math.round(product.priceUsd * 100),
              product_data: {
                name: `ClipRewards Studio — ${product.name}`,
                description: product.tagline,
              },
              ...(product.kind === "subscription"
                ? {
                    recurring: {
                      interval: product.billingCycle === "yearly" ? "year" : "month",
                    },
                  }
                : {}),
            },
            quantity: 1,
          };

      const session = await stripe.checkout.sessions.create({
        mode,
        line_items: [lineItem],
        client_reference_id: userId,
        ...(mode === "subscription" ? { subscription_data: { metadata: { userId } } } : {}),
        metadata: {
          productId: product.id,
          userId,
        },
        success_url: `${appUrl}/pricing?checkout=success&product=${encodeURIComponent(product.id)}`,
        cancel_url: `${appUrl}/pricing?checkout=canceled`,
      });

      return NextResponse.json({
        mode: "stripe",
        checkoutUrl: session.url,
      });
    }

    // Without Stripe, free "demo" activation is for local development only.
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "Payments are not set up yet." }, { status: 503 });
    }

    const current = getBillingState(userId);
    const updated = saveBillingState(applyProductPurchase(current, product), userId);
    return NextResponse.json({
      mode: "demo",
      product,
      billing: updated,
      quota: getAvailableClipQuota(updated),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Checkout failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

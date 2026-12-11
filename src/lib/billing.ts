import type { PlanTier, UserBillingState } from "./types";

export interface PricingProduct {
  id: string;
  kind: "credit_pack" | "subscription";
  name: string;
  tagline: string;
  priceUsd: number;
  billingCycle?: "monthly" | "yearly";
  creditsGranted?: number;
  planTier?: PlanTier;
  monthlyAllowance?: number;
  badge?: string;
  features: string[];
  stripePriceEnv?: string;
}

export const FREE_STARTER_CLIPS = 10;

export function isSaasBillingEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_SAAS_BILLING_ENABLED === "true" ||
    process.env.SAAS_BILLING_ENABLED === "true"
  );
}

export const PRICING_CATALOG: PricingProduct[] = [
  {
    id: "pack_15",
    kind: "credit_pack",
    name: "Starter Pack",
    tagline: "Pay-as-you-go clips that never expire",
    priceUsd: 9,
    creditsGranted: 15,
    features: [
      "15 HD 9:16 vertical clip exports",
      "Line-by-line animated ASS captions",
      "YouTube + Desktop video sources",
      "Credits never expire",
    ],
    stripePriceEnv: "STRIPE_PRICE_CREDITS_15",
  },
  {
    id: "pack_50",
    kind: "credit_pack",
    name: "Creator Pack",
    tagline: "Built for active Content Rewards clippers",
    priceUsd: 24,
    creditsGranted: 50,
    badge: "Best Value",
    features: [
      "50 HD 9:16 vertical clip exports",
      "All 6 viral caption presets + custom colors",
      "AI Viral Hook Finder & CPM calculator",
      "Credits never expire",
    ],
    stripePriceEnv: "STRIPE_PRICE_CREDITS_50",
  },
  {
    id: "pack_150",
    kind: "credit_pack",
    name: "Agency Pack",
    tagline: "Scale multi-account daily clipping",
    priceUsd: 59,
    creditsGranted: 150,
    features: [
      "150 HD 9:16 vertical clip exports",
      "Campaign watermark & hook presets",
      "OpenAI Whisper + Local Whisper support",
      "Credits never expire",
    ],
    stripePriceEnv: "STRIPE_PRICE_CREDITS_150",
  },
  {
    id: "sub_pro_monthly",
    kind: "subscription",
    name: "Pro Clipper Monthly",
    tagline: "Steady monthly clip allowance for full-time clippers",
    priceUsd: 19,
    billingCycle: "monthly",
    planTier: "pro_monthly",
    monthlyAllowance: 100,
    features: [
      "100 clip exports / month",
      "Zero ClipRewards watermark",
      "OpenAI Whisper transcription (when configured)",
      "Cancel anytime",
    ],
    stripePriceEnv: "STRIPE_PRICE_PRO_MONTHLY",
  },
  {
    id: "sub_pro_yearly",
    kind: "subscription",
    name: "Pro Clipper Yearly",
    tagline: "Save 30% with annual billing",
    priceUsd: 159,
    billingCycle: "yearly",
    planTier: "pro_yearly",
    monthlyAllowance: 125,
    badge: "Save 30%",
    features: [
      "1,500 clip exports / year (125/mo)",
      "Zero ClipRewards watermark",
      "AI Hook Finder",
      "2 months free vs monthly",
    ],
    stripePriceEnv: "STRIPE_PRICE_PRO_YEARLY",
  },
  {
    id: "sub_studio_monthly",
    kind: "subscription",
    name: "Studio Unlimited Monthly",
    tagline: "Unlimited exports for clipping teams & agencies",
    priceUsd: 49,
    billingCycle: "monthly",
    planTier: "studio_monthly",
    monthlyAllowance: 999999,
    features: [
      "Unlimited 9:16 vertical clip exports",
      "Unlimited YouTube & desktop uploads",
      "All caption presets & campaign checklists",
      "Cancel anytime",
    ],
    stripePriceEnv: "STRIPE_PRICE_STUDIO_MONTHLY",
  },
  {
    id: "sub_studio_yearly",
    kind: "subscription",
    name: "Studio Unlimited Yearly",
    tagline: "Best rate for agencies dominating Content Rewards",
    priceUsd: 399,
    billingCycle: "yearly",
    planTier: "studio_yearly",
    monthlyAllowance: 999999,
    badge: "Save 32%",
    features: [
      "Unlimited 9:16 vertical clip exports all year",
      "Unlimited YouTube & desktop uploads",
      "All caption presets & campaign checklists",
      "Save $189 compared to monthly",
    ],
    stripePriceEnv: "STRIPE_PRICE_STUDIO_YEARLY",
  },
];

export function getProductById(productId: string): PricingProduct | undefined {
  return PRICING_CATALOG.find((p) => p.id === productId);
}

export function getAvailableClipQuota(state: UserBillingState): {
  canExport: boolean;
  totalRemaining: number;
  isUnlimited: boolean;
  sourceLabel: string;
} {
  if (!isSaasBillingEnabled()) {
    return {
      canExport: true,
      totalRemaining: 999999,
      isUnlimited: true,
      sourceLabel: "Open-Source Free",
    };
  }
  if (state.plan === "studio_monthly" || state.plan === "studio_yearly") {
    return {
      canExport: true,
      totalRemaining: 999999,
      isUnlimited: true,
      sourceLabel: "Studio Unlimited",
    };
  }
  const total =
    Math.max(0, state.freeClipsRemaining) +
    Math.max(0, state.monthlyAllowanceRemaining) +
    Math.max(0, state.creditsBalance);

  let sourceLabel = "Out of Credits";
  if (state.freeClipsRemaining > 0) {
    sourceLabel = `${state.freeClipsRemaining} Free Starter`;
  } else if (state.monthlyAllowanceRemaining > 0) {
    sourceLabel = `${state.monthlyAllowanceRemaining} Plan Quota`;
  } else if (state.creditsBalance > 0) {
    sourceLabel = `${state.creditsBalance} Top-up Credits`;
  }

  return {
    canExport: total > 0,
    totalRemaining: total,
    isUnlimited: false,
    sourceLabel,
  };
}

export function consumeOneClipCredit(
  state: UserBillingState,
  clipTitle: string
): UserBillingState {
  if (!isSaasBillingEnabled()) {
    return {
      ...state,
      totalClipsExported: state.totalClipsExported + 1,
      transactions: [
        {
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: "clip_export" as const,
          label: `Exported "${clipTitle}" (Free Open-Source)`,
          deltaCredits: 0,
          amountUsd: 0,
          createdAt: new Date().toISOString(),
        },
        ...state.transactions,
      ].slice(0, 50),
    };
  }

  const quota = getAvailableClipQuota(state);
  if (!quota.canExport) {
    throw new Error("NO_CREDITS_REMAINING");
  }

  const next: UserBillingState = {
    ...state,
    totalClipsExported: state.totalClipsExported + 1,
    transactions: [...state.transactions],
  };

  if (next.plan === "studio_monthly" || next.plan === "studio_yearly") {
    next.transactions.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "clip_export",
      label: `Exported "${clipTitle}" (Unlimited Plan)`,
      deltaCredits: 0,
      amountUsd: 0,
      createdAt: new Date().toISOString(),
    });
    return next;
  }

  if (next.freeClipsRemaining > 0) {
    next.freeClipsRemaining -= 1;
  } else if (next.monthlyAllowanceRemaining > 0) {
    next.monthlyAllowanceRemaining -= 1;
  } else if (next.creditsBalance > 0) {
    next.creditsBalance -= 1;
  }

  next.transactions.unshift({
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: "clip_export",
    label: `Exported "${clipTitle}"`,
    deltaCredits: -1,
    amountUsd: 0,
    createdAt: new Date().toISOString(),
  });
  next.transactions = next.transactions.slice(0, 50);

  return next;
}

export function applyProductPurchase(
  state: UserBillingState,
  product: PricingProduct
): UserBillingState {
  const next: UserBillingState = {
    ...state,
    transactions: [...state.transactions],
  };

  if (product.kind === "credit_pack" && product.creditsGranted) {
    next.creditsBalance += product.creditsGranted;
    next.transactions.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "credit_pack",
      label: `Purchased ${product.name} (+${product.creditsGranted} credits)`,
      deltaCredits: product.creditsGranted,
      amountUsd: product.priceUsd,
      createdAt: new Date().toISOString(),
    });
  } else if (product.kind === "subscription" && product.planTier) {
    next.plan = product.planTier;
    next.subscriptionStatus = "active";
    next.billingCycle = product.billingCycle || "monthly";
    next.monthlyAllowanceRemaining = product.monthlyAllowance || 100;
    next.allowanceResetAt = new Date(Date.now() + 30 * 86400_000).toISOString();
    const days = product.billingCycle === "yearly" ? 365 : 30;
    next.renewalDate = new Date(Date.now() + days * 86400_000).toISOString();
    next.transactions.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "subscription",
      label: `Subscribed to ${product.name}`,
      deltaCredits: product.monthlyAllowance || 0,
      amountUsd: product.priceUsd,
      createdAt: new Date().toISOString(),
    });
  }

  next.transactions = next.transactions.slice(0, 50);
  return next;
}

/** Plans are "per month", including yearly ones: top the allowance up when a month has passed. */
export function refillAllowance(state: UserBillingState, now = Date.now()): UserBillingState {
  if (state.plan === "free" || !state.allowanceResetAt || !state.renewalDate) return state;
  const resetAt = Date.parse(state.allowanceResetAt);
  if (now < resetAt || resetAt >= Date.parse(state.renewalDate)) return state;
  const product = PRICING_CATALOG.find((p) => p.planTier === state.plan);
  const month = 30 * 86400_000;
  const nextReset = resetAt + (Math.floor((now - resetAt) / month) + 1) * month;
  return {
    ...state,
    monthlyAllowanceRemaining: product?.monthlyAllowance || 0,
    allowanceResetAt: new Date(nextReset).toISOString(),
  };
}

/** Return the one credit taken from `before` when a render fails. */
export function refundCredit(
  current: UserBillingState,
  before: UserBillingState,
  after: UserBillingState
): UserBillingState {
  const back = (key: "freeClipsRemaining" | "monthlyAllowanceRemaining" | "creditsBalance") =>
    current[key] + (before[key] - after[key]);
  const added = after.transactions[0]?.id;
  return {
    ...current,
    freeClipsRemaining: back("freeClipsRemaining"),
    monthlyAllowanceRemaining: back("monthlyAllowanceRemaining"),
    creditsBalance: back("creditsBalance"),
    totalClipsExported: Math.max(0, current.totalClipsExported - 1),
    transactions: current.transactions.filter((t) => t.id !== added),
  };
}

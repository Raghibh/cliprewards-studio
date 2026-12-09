"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Coins,
  Crown,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getAvailableClipQuota, PRICING_CATALOG } from "@/lib/billing";
import type { UserBillingState } from "@/lib/types";

export default function PricingPage() {
  const [billing, setBilling] = useState<UserBillingState | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [cycle, setCycle] = useState<"monthly" | "yearly">("yearly");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    const res = await fetch("/api/billing");
    if (res.ok) {
      const data = await res.json();
      setBilling(data.billing);
      setStripeConfigured(Boolean(data.stripeConfigured));
    }
  }, []);

  useEffect(() => {
    loadBilling();
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success") {
      setBanner("Payment confirmed! Your credits / subscription have been updated.");
    } else if (params.get("checkout") === "canceled") {
      setBanner("Checkout was canceled. No charges were made.");
    }
  }, [loadBilling]);

  const handleCheckout = async (productId: string) => {
    setLoadingId(productId);
    setBanner(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Checkout failed");
      if (data.mode === "stripe" && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.billing) {
        setBilling(data.billing);
        setBanner(`Activated ${data.product?.name}! Your updated balance is live.`);
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setLoadingId(null);
    }
  };

  const handleBillingAction = async (action: "cancel_subscription" | "reset_demo") => {
    setLoadingId(action);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (res.ok && data.billing) {
        setBilling(data.billing);
        setBanner(
          action === "reset_demo"
            ? "Demo account reset to 10 Free Starter Clips."
            : "Subscription canceled. Reverted to Free tier."
        );
      }
    } finally {
      setLoadingId(null);
    }
  };

  const quota = billing ? getAvailableClipQuota(billing) : null;
  const creditPacks = PRICING_CATALOG.filter((p) => p.kind === "credit_pack");
  const subscriptions = PRICING_CATALOG.filter(
    (p) => p.kind === "subscription" && p.billingCycle === cycle
  );

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-100">
      <Navbar billing={billing} />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:underline mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Clip Studio
            </Link>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              Free Starter Clips, Credit Packs & Subscriptions
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Start free with 10 full HD 9:16 exports. Scale up with non-expiring credit packs or Monthly / Yearly plans.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {billing?.subscriptionStatus === "active" && (
              <button
                type="button"
                disabled={loadingId !== null}
                onClick={() => handleBillingAction("cancel_subscription")}
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                Cancel Subscription
              </button>
            )}
            <button
              type="button"
              disabled={loadingId !== null}
              onClick={() => handleBillingAction("reset_demo")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Demo Quota
            </button>
          </div>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {banner}
          </div>
        )}

        {/* Current Quota Summary */}
        {billing && quota && (
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Active Plan</p>
              <p className="mt-1 text-lg font-bold uppercase text-white">
                {billing.plan.replace("_", " ")}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Free Starter Clips</p>
              <p className="mt-1 text-lg font-bold text-amber-300">
                {billing.freeClipsRemaining} remaining
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Top-Up Credits</p>
              <p className="mt-1 text-lg font-bold text-cyan-300">
                {billing.creditsBalance} credits
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Total Clips Exported</p>
              <p className="mt-1 text-lg font-bold text-emerald-400">
                {billing.totalClipsExported} clips
              </p>
            </div>
          </div>
        )}

        {/* Free Tier + Subscriptions */}
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-400" />
              <h2 className="text-xl font-bold text-white">
                Monthly & Yearly Plans
              </h2>
            </div>

            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setCycle("monthly")}
                className={`rounded-lg px-4 py-1.5 font-semibold transition cursor-pointer ${
                  cycle === "monthly"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setCycle("yearly")}
                className={`rounded-lg px-4 py-1.5 font-semibold transition cursor-pointer ${
                  cycle === "yearly"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Yearly (Save up to 32%)
              </button>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {/* Free Starter Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
              <div>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                  Included Free
                </span>
                <h3 className="mt-3 text-xl font-bold text-white">
                  Free Starter
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Try the full clipping & line-by-line caption workflow free.
                </p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold text-white">$0</span>
                  <span className="text-xs text-slate-400">/ 10 free clips</span>
                </div>
                <ul className="mt-5 space-y-2 text-xs text-slate-300">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-400" />10 free 9:16 HD clip exports
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-400" />
                    YouTube & Desktop video upload
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-400" />
                    Local Whisper transcription (offline)
                  </li>
                </ul>
              </div>
              <Link
                href="/"
                className="mt-6 inline-flex w-full items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700"
              >
                Start Clipping Free
              </Link>
            </div>

            {/* Active Monthly / Yearly Plans */}
            {subscriptions.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-col justify-between rounded-2xl border border-amber-400/40 bg-gradient-to-b from-amber-400/10 to-slate-950 p-6 shadow-xl shadow-amber-500/5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                      {plan.badge || "Creator Plan"}
                    </span>
                    <ShieldCheck className="h-4 w-4 text-amber-400" />
                  </div>
                  <h3 className="mt-3 text-xl font-bold text-white">
                    {plan.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">{plan.tagline}</p>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold text-white">
                      ${plan.priceUsd}
                    </span>
                    <span className="text-xs text-slate-400">
                      /{plan.billingCycle === "yearly" ? "year" : "month"}
                    </span>
                  </div>
                  <ul className="mt-5 space-y-2 text-xs text-slate-300">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => handleCheckout(plan.id)}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {loadingId === plan.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4" />
                  )}
                  <span>
                    {stripeConfigured ? "Subscribe via Stripe" : "Activate Plan (Demo)"}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* One-Time Credit Packs */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Coins className="h-5 w-5 text-cyan-400" />
            <h2 className="text-xl font-bold text-white">
              Pay-As-You-Go Credit Packs
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {creditPacks.map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/50 p-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-white">{pack.name}</h3>
                    {pack.badge && (
                      <span className="rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300">
                        {pack.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{pack.tagline}</p>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-white">
                      ${pack.priceUsd}
                    </span>
                    <span className="text-sm font-bold text-cyan-300">
                      +{pack.creditsGranted} credits
                    </span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-slate-300">
                    {pack.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => handleCheckout(pack.id)}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  {loadingId === pack.id && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>Buy {pack.creditsGranted} Credits</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Billing Ledger */}
        {billing && billing.transactions.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
              Recent Credits & Billing Activity
            </h2>
            <div className="divide-y divide-slate-800/80 text-xs">
              {billing.transactions.slice(0, 10).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between py-2.5"
                >
                  <div>
                    <p className="font-medium text-white">{tx.label}</p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <span
                      className={
                        tx.deltaCredits >= 0
                          ? "font-bold text-emerald-400"
                          : "font-bold text-amber-300"
                      }
                    >
                      {tx.deltaCredits >= 0 ? `+${tx.deltaCredits}` : tx.deltaCredits}{" "}
                      credits
                    </span>
                    {tx.amountUsd > 0 && (
                      <span className="block text-[11px] text-slate-400">
                        ${tx.amountUsd} USD
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

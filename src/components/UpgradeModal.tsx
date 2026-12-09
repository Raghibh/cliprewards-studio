"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Coins, Crown, Loader2, Sparkles, X, Zap } from "lucide-react";
import { PRICING_CATALOG } from "@/lib/billing";
import type { UserBillingState } from "@/lib/types";

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  billing: UserBillingState | null;
  stripeConfigured: boolean;
  onPurchased: (updatedBilling: UserBillingState) => void;
  reasonMessage?: string;
}

export function UpgradeModal({
  open,
  onClose,
  billing,
  stripeConfigured,
  onPurchased,
  reasonMessage,
}: UpgradeModalProps) {
  const [cycle, setCycle] = useState<"monthly" | "yearly">("yearly");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const creditPacks = PRICING_CATALOG.filter((p) => p.kind === "credit_pack");
  const subscriptions = PRICING_CATALOG.filter(
    (p) => p.kind === "subscription" && p.billingCycle === cycle
  );

  const handleCheckout = async (productId: string) => {
    setLoadingId(productId);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Checkout failed");
      }
      if (data.mode === "stripe" && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.billing) {
        onPurchased(data.billing);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#0b0f19] p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {stripeConfigured
                ? "Stripe Checkout Ready"
                : "Instant Sandbox Checkout (No Stripe Key Required)"}
            </span>
          </div>
          <h2 className="mt-2.5 text-2xl font-bold text-white">
            Unlock More Clips for Content Rewards
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {reasonMessage ||
              "Start with 10 free clips. Top up with one-time credits or save up to 32% with Monthly / Yearly plans."}
          </p>
          {billing && (
            <p className="mt-2 text-xs text-slate-400">
              Current balance:{" "}
              <strong className="text-amber-300">
                {billing.freeClipsRemaining} free
              </strong>{" "}
              •{" "}
              <strong className="text-white">
                {billing.creditsBalance} top-up credits
              </strong>{" "}
              • Plan: <strong className="text-white uppercase">{billing.plan}</strong>
            </p>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Subscriptions Section */}
        <div className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                Monthly & Yearly Subscriptions
              </h3>
            </div>
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setCycle("monthly")}
                className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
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
                className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                  cycle === "yearly"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Yearly (Save 30%+)
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {subscriptions.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-col justify-between rounded-xl border border-amber-400/30 bg-gradient-to-b from-amber-400/10 to-slate-950 p-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-white">
                      {plan.name}
                    </span>
                    {plan.badge && (
                      <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{plan.tagline}</p>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-white">
                      ${plan.priceUsd}
                    </span>
                    <span className="text-xs text-slate-400">
                      /{plan.billingCycle === "yearly" ? "year" : "month"}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {plan.features.map((f) => (
                      <li
                        key={f}
                        className="flex items-center gap-2 text-xs text-slate-300"
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => handleCheckout(plan.id)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {loadingId === plan.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4" />
                  )}
                  <span>
                    {stripeConfigured ? "Subscribe with Stripe" : "Activate Plan (Demo)"}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* One-Time Credit Packs */}
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Coins className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              One-Time Credit Packs (Never Expire)
            </h3>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {creditPacks.map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950 p-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">
                      {pack.name}
                    </span>
                    {pack.badge && (
                      <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                        {pack.badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-extrabold text-white">
                      ${pack.priceUsd}
                    </span>
                    <span className="text-xs font-semibold text-cyan-300">
                      +{pack.creditsGranted} credits
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{pack.tagline}</p>
                </div>

                <button
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => handleCheckout(pack.id)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  {loadingId === pack.id && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Buy {pack.creditsGranted} Credits</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
          <span>Want full billing history or subscription management?</span>
          <Link
            href="/pricing"
            onClick={onClose}
            className="font-semibold text-amber-300 hover:underline"
          >
            Open Billing & Plans Page →
          </Link>
        </div>
      </div>
    </div>
  );
}

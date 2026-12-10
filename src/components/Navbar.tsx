"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Coins, Crown, ExternalLink, Sparkles, UserCircle2 } from "lucide-react";
import type { UserBillingState, UserProfile } from "@/lib/types";
import { getAvailableClipQuota } from "@/lib/billing";

interface NavbarProps {
  billing: UserBillingState | null;
  user?: UserProfile | null;
  billingEnabled?: boolean;
  onOpenUpgrade?: () => void;
  onOpenAccount?: () => void;
}

export function Navbar({
  billing,
  user,
  billingEnabled = false,
  onOpenUpgrade,
  onOpenAccount,
}: NavbarProps) {
  const pathname = usePathname();
  const quota = billing ? getAvailableClipQuota(billing) : null;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#07090f]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1480px] items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-slate-950 shadow-lg shadow-amber-500/20 transition group-hover:scale-105">
              <Clapperboard className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold tracking-tight text-white">
                  ClipRewards
                </span>
                <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 border border-amber-400/30">
                  Open Source
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                YouTube & Desktop Clipper + AI Video Assembler
              </p>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1 rounded-lg bg-slate-900/80 p-1 border border-slate-800">
            <Link
              href="/"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                pathname === "/"
                  ? "bg-slate-800 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Studio
            </Link>
            {billingEnabled && (
              <Link
                href="/pricing"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  pathname === "/pricing"
                    ? "bg-slate-800 text-white shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Credits & Plans
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user && onOpenAccount && (
            <button
              type="button"
              onClick={onOpenAccount}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
              title="Switch creator workspace"
            >
              <UserCircle2 className="h-3.5 w-3.5 text-cyan-400" />
              <span className="max-w-[110px] truncate font-medium">
                {user.name}
              </span>
            </button>
          )}

          {billingEnabled ? (
            <>
              {quota && billing && (
                <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs">
                  {quota.isUnlimited ? (
                    <Crown className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Coins className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span className="font-semibold text-white">
                    {quota.isUnlimited ? "Unlimited" : `${quota.totalRemaining} Clips Left`}
                  </span>
                </div>
              )}

              {onOpenUpgrade ? (
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Upgrade / Credits</span>
                </button>
              ) : (
                <Link
                  href="/pricing"
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Pricing</span>
                </Link>
              )}
            </>
          ) : (
            <>
              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Unlimited Free</span>
              </div>
              <a
                href="https://automateunit.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110"
              >
                <span>Built by AutomateUnit</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

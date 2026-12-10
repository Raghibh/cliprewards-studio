import assert from "node:assert/strict";
import test from "node:test";
import {
  applyProductPurchase,
  consumeOneClipCredit,
  FREE_STARTER_CLIPS,
  getAvailableClipQuota,
  getProductById,
} from "../src/lib/billing.ts";
import { evaluateCampaignCompliance, SAMPLE_CAMPAIGNS } from "../src/lib/campaigns.ts";
import type { UserBillingState } from "../src/lib/types.ts";

function makeFreshBilling(): UserBillingState {
  return {
    userId: "test-user",
    plan: "free",
    freeClipsRemaining: FREE_STARTER_CLIPS,
    creditsBalance: 0,
    monthlyAllowanceRemaining: 0,
    totalClipsExported: 0,
    subscriptionStatus: "none",
    billingCycle: "none",
    renewalDate: null,
    transactions: [],
  };
}

test("open-source mode defaults to unlimited free exports", () => {
  delete process.env.SAAS_BILLING_ENABLED;
  delete process.env.NEXT_PUBLIC_SAAS_BILLING_ENABLED;
  let state = makeFreshBilling();
  state.freeClipsRemaining = 0;

  const quota = getAvailableClipQuota(state);
  assert.equal(quota.canExport, true);
  assert.equal(quota.isUnlimited, true);
  assert.equal(quota.sourceLabel, "Open-Source Free");

  const after = consumeOneClipCredit(state, "Free Open Source Clip");
  assert.equal(after.totalClipsExported, 1);
});

test("SaaS billing mode enforces 10 free starter clips and blocks at zero", () => {
  process.env.SAAS_BILLING_ENABLED = "true";
  try {
    let state = makeFreshBilling();
    assert.equal(FREE_STARTER_CLIPS, 10);
    assert.equal(getAvailableClipQuota(state).totalRemaining, 10);

    for (let i = 1; i <= 10; i++) {
      state = consumeOneClipCredit(state, `Clip ${i}`);
    }

    assert.equal(state.freeClipsRemaining, 0);
    assert.equal(getAvailableClipQuota(state).canExport, false);
    assert.throws(() => consumeOneClipCredit(state, "Clip 11"), /NO_CREDITS_REMAINING/);
  } finally {
    delete process.env.SAAS_BILLING_ENABLED;
  }
});

test("credit pack top-up adds non-expiring credits and allows export in SaaS mode", () => {
  process.env.SAAS_BILLING_ENABLED = "true";
  try {
    let state = makeFreshBilling();
    state.freeClipsRemaining = 0;

    const pack = getProductById("pack_50");
    assert.ok(pack);
    state = applyProductPurchase(state, pack);
    assert.equal(state.creditsBalance, 50);

    state = consumeOneClipCredit(state, "Paid Clip");
    assert.equal(state.creditsBalance, 49);
  } finally {
    delete process.env.SAAS_BILLING_ENABLED;
  }
});

test("yearly subscription sets plan tier and allowance", () => {
  let state = makeFreshBilling();
  const yearly = getProductById("sub_pro_yearly");
  assert.ok(yearly);

  state = applyProductPurchase(state, yearly);
  assert.equal(state.plan, "pro_yearly");
  assert.equal(state.billingCycle, "yearly");
  assert.equal(state.subscriptionStatus, "active");
  assert.equal(state.monthlyAllowanceRemaining, 125);
});

test("Content Rewards campaign compliance validates duration and watermark", () => {
  const campaign = SAMPLE_CAMPAIGNS[0];
  const failRes = evaluateCampaignCompliance(8, true, "", campaign);
  assert.equal(failRes.passed, false);

  const passRes = evaluateCampaignCompliance(
    28,
    true,
    campaign.requiredWatermark,
    campaign
  );
  assert.equal(passRes.passed, true);
});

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

test("free starter clips decrement and block at zero", () => {
  let state = makeFreshBilling();
  assert.equal(getAvailableClipQuota(state).totalRemaining, 3);

  state = consumeOneClipCredit(state, "Clip 1");
  state = consumeOneClipCredit(state, "Clip 2");
  state = consumeOneClipCredit(state, "Clip 3");

  assert.equal(state.freeClipsRemaining, 0);
  assert.equal(getAvailableClipQuota(state).canExport, false);
  assert.throws(() => consumeOneClipCredit(state, "Clip 4"), /NO_CREDITS_REMAINING/);
});

test("credit pack top-up adds non-expiring credits and allows export", () => {
  let state = makeFreshBilling();
  state.freeClipsRemaining = 0;

  const pack = getProductById("pack_50");
  assert.ok(pack);
  state = applyProductPurchase(state, pack);
  assert.equal(state.creditsBalance, 50);

  state = consumeOneClipCredit(state, "Paid Clip");
  assert.equal(state.creditsBalance, 49);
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

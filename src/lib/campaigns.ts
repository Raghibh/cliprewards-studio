import type { ContentRewardsCampaign } from "./types";

export const SAMPLE_CAMPAIGNS: ContentRewardsCampaign[] = [
  {
    id: "cr-podcast-alpha",
    brand: "Founder Talk Show",
    title: "High-Retention Podcast Clips ($2.00 CPM)",
    cpmUsd: 2.0,
    minDurationSec: 15,
    maxDurationSec: 58,
    platforms: ["TikTok", "Instagram Reels", "YouTube Shorts"],
    requiredWatermark: "@FounderTalkClips",
    requiredHashtags: ["#foundertalk", "#business", "#clipping"],
    briefSummary:
      "Clip punchy 15-58s stories with line-by-line bold captions, hook banner in first 3 seconds, and campaign handle visible.",
    maxPayoutUsd: 1500,
  },
  {
    id: "cr-gaming-arena",
    brand: "Apex Arena Live",
    title: "Streamer Reactions & Clutch Moments ($1.40 CPM)",
    cpmUsd: 1.4,
    minDurationSec: 10,
    maxDurationSec: 45,
    platforms: ["TikTok", "YouTube Shorts"],
    requiredWatermark: "#ApexArena",
    requiredHashtags: ["#gaming", "#streamclips", "#apexarena"],
    briefSummary:
      "Vertical 9:16 edit with animated neon captions centered above TikTok UI safe-zone and fast opening hook.",
    maxPayoutUsd: 800,
  },
  {
    id: "cr-creator-economy",
    brand: "Creator Lab",
    title: "AI & Side Hustle Breakdown ($2.50 CPM)",
    cpmUsd: 2.5,
    minDurationSec: 20,
    maxDurationSec: 60,
    platforms: ["Instagram Reels", "YouTube Shorts", "TikTok"],
    requiredWatermark: "@CreatorLabHQ",
    requiredHashtags: ["#aitools", "#creatoreconomy", "#contentrewards"],
    briefSummary:
      "Must maintain 9:16 format, clear line-by-line captions, and zero copyright music blocks.",
    maxPayoutUsd: 2500,
  },
];

export function evaluateCampaignCompliance(
  durationSec: number,
  hasCaptions: boolean,
  watermarkText: string,
  campaign: ContentRewardsCampaign | null
): { passed: boolean; checks: Array<{ label: string; ok: boolean }> } {
  if (!campaign) {
    return {
      passed: durationSec >= 3 && hasCaptions,
      checks: [
        { label: "Clip duration >= 3s", ok: durationSec >= 3 },
        { label: "Line-by-line captions enabled", ok: hasCaptions },
      ],
    };
  }

  const durationOk =
    durationSec >= campaign.minDurationSec && durationSec <= campaign.maxDurationSec;
  const watermarkOk =
    !campaign.requiredWatermark ||
    watermarkText.trim().toLowerCase().includes(campaign.requiredWatermark.toLowerCase());

  const checks = [
    {
      label: `Duration ${campaign.minDurationSec}s - ${campaign.maxDurationSec}s (now ${durationSec.toFixed(1)}s)`,
      ok: durationOk,
    },
    { label: "Line-by-line animated captions ready", ok: hasCaptions },
    {
      label: `Campaign tag "${campaign.requiredWatermark}" applied`,
      ok: watermarkOk,
    },
  ];

  return {
    passed: checks.every((c) => c.ok),
    checks,
  };
}

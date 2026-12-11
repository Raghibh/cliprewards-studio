export interface WordToken {
  word: string;
  start: number;
  end: number;
  emphasis?: boolean;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words: WordToken[];
}

export interface CaptionStyleConfig {
  presetId: string;
  fontFamily: string;
  fontSize: number;
  primaryColor: string;
  highlightColor: string;
  outlineColor: string;
  backgroundEnabled: boolean;
  backgroundColor: string;
  uppercase: boolean;
  popScale: boolean;
  xPercent: number;
  yPercent: number;
}

export interface ViralHookCandidate {
  id: string;
  title: string;
  hookText: string;
  start: number;
  end: number;
  score: number;
  reason: string;
}

export interface SilenceSegment {
  start: number;
  end: number;
  duration: number;
}

export interface AudioAnalysisResult {
  peaks: number[];
  silences: SilenceSegment[];
  duration: number;
}

export type CropMode = "blur" | "crop" | "split";
export type ExportAspect = "9:16" | "16:9";

export interface AssemblerAsset {
  id: string;
  kind: "video" | "image" | "audio";
  name: string;
  filePath: string;
  streamUrl: string;
  duration: number;
  width?: number;
  height?: number;
}

export interface VideoSource {
  id: string;
  userId?: string;
  kind: "youtube" | "desktop" | "sample" | "broll";
  title: string;
  channel: string;
  sourceUrl?: string;
  filePath: string;
  streamUrl: string;
  duration: number;
  width: number;
  height: number;
  focusXPercent?: number;
  createdAt: string;
}

export interface ContentRewardsCampaign {
  id: string;
  brand: string;
  title: string;
  cpmUsd: number;
  minDurationSec: number;
  maxDurationSec: number;
  platforms: Array<"TikTok" | "Instagram Reels" | "YouTube Shorts">;
  requiredWatermark: string;
  requiredHashtags: string[];
  briefSummary: string;
  sampleYoutubeUrl?: string;
  maxPayoutUsd: number;
}

export type PlanTier = "free" | "pro_monthly" | "pro_yearly" | "studio_monthly" | "studio_yearly";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface UserBillingState {
  userId: string;
  plan: PlanTier;
  freeClipsRemaining: number;
  creditsBalance: number;
  monthlyAllowanceRemaining: number;
  totalClipsExported: number;
  subscriptionStatus: "none" | "active" | "canceled";
  billingCycle: "none" | "monthly" | "yearly";
  renewalDate: string | null;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  allowanceResetAt?: string | null;
  transactions: BillingTransaction[];
}

export interface BillingTransaction {
  id: string;
  type: "free_grant" | "credit_pack" | "subscription" | "clip_export";
  label: string;
  deltaCredits: number;
  amountUsd: number;
  createdAt: string;
}

export interface ExportedClipRecord {
  id: string;
  userId?: string;
  sourceId: string;
  title: string;
  startTime: number;
  endTime: number;
  duration: number;
  downloadUrl: string;
  campaignId?: string;
  cropMode?: CropMode;
  createdAt: string;
  sizeBytes: number;
}

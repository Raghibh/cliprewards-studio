import { NextResponse } from "next/server";
import { getCurrentUserId, signInRequired } from "@/lib/auth";
import fs from "node:fs";
import path from "node:path";
import { SAMPLE_FILE } from "@/lib/media";
import { addVideoSource, UPLOADS_DIR } from "@/lib/store";
import type { AudioAnalysisResult, CaptionCue, VideoSource, ViralHookCandidate } from "@/lib/types";
import { generateSampleDemoVideo } from "@/lib/worker";

export const runtime = "nodejs";

const DEMO_CUES: CaptionCue[] = [
  {
    id: "demo-1",
    start: 0.2,
    end: 2.6,
    text: "Nobody tells you this secret",
    words: [
      { word: "Nobody", start: 0.2, end: 0.7, emphasis: true },
      { word: "tells", start: 0.7, end: 1.1 },
      { word: "you", start: 1.1, end: 1.4 },
      { word: "this", start: 1.4, end: 1.8 },
      { word: "secret", start: 1.8, end: 2.6, emphasis: true },
    ],
  },
  {
    id: "demo-2",
    start: 2.7,
    end: 5.5,
    text: "about Content Rewards clipping.",
    words: [
      { word: "about", start: 2.7, end: 3.1 },
      { word: "Content", start: 3.1, end: 3.8, emphasis: true },
      { word: "Rewards", start: 3.8, end: 4.5, emphasis: true },
      { word: "clipping.", start: 4.5, end: 5.5 },
    ],
  },
  {
    id: "demo-3",
    start: 6.4,
    end: 9.2,
    text: "The first 3 seconds decide",
    words: [
      { word: "The", start: 6.4, end: 6.7 },
      { word: "first", start: 6.7, end: 7.2 },
      { word: "3", start: 7.2, end: 7.7, emphasis: true },
      { word: "seconds", start: 7.7, end: 8.5, emphasis: true },
      { word: "decide", start: 8.5, end: 9.2 },
    ],
  },
  {
    id: "demo-4",
    start: 9.3,
    end: 12.0,
    text: "if your short hits a million!",
    words: [
      { word: "if", start: 9.3, end: 9.6 },
      { word: "your", start: 9.6, end: 10.0 },
      { word: "short", start: 10.0, end: 10.5 },
      { word: "hits", start: 10.5, end: 10.9 },
      { word: "a", start: 10.9, end: 11.1 },
      { word: "million!", start: 11.1, end: 12.0, emphasis: true },
    ],
  },
  {
    id: "demo-5",
    start: 12.9,
    end: 15.6,
    text: "Use bold line-by-line captions",
    words: [
      { word: "Use", start: 12.9, end: 13.3 },
      { word: "bold", start: 13.3, end: 13.8, emphasis: true },
      { word: "line-by-line", start: 13.8, end: 14.8, emphasis: true },
      { word: "captions", start: 14.8, end: 15.6 },
    ],
  },
  {
    id: "demo-6",
    start: 15.7,
    end: 18.6,
    text: "and watch your CPM skyrocket.",
    words: [
      { word: "and", start: 15.7, end: 16.0 },
      { word: "watch", start: 16.0, end: 16.6 },
      { word: "your", start: 16.6, end: 17.0 },
      { word: "CPM", start: 17.0, end: 17.7, emphasis: true },
      { word: "skyrocket.", start: 17.7, end: 18.6, emphasis: true },
    ],
  },
  {
    id: "demo-7",
    start: 18.8,
    end: 21.6,
    text: "Export in 9:16 and post today!",
    words: [
      { word: "Export", start: 18.8, end: 19.3, emphasis: true },
      { word: "in", start: 19.3, end: 19.6 },
      { word: "9:16", start: 19.6, end: 20.3, emphasis: true },
      { word: "and", start: 20.3, end: 20.6 },
      { word: "post", start: 20.6, end: 21.0 },
      { word: "today!", start: 21.0, end: 21.6 },
    ],
  },
];

const DEMO_HOOKS: ViralHookCandidate[] = [
  {
    id: "demo-hook-1",
    title: "3-Second CPM Secret",
    hookText: "THE 3-SECOND CPM SECRET 🔥",
    start: 0.0,
    end: 18.6,
    score: 94,
    reason: "Strong curiosity opener + clear numeric hook ('3 seconds', 'million') + CPM payoff.",
  },
  {
    id: "demo-hook-2",
    title: "Bold Captions Skyrocket Views",
    hookText: "WHY CAPTIONS 3X YOUR CPM 📈",
    start: 6.4,
    end: 21.6,
    score: 88,
    reason: "Actionable editing advice ideal for Content Rewards creator campaigns.",
  },
];

const DEMO_WAVEFORM: AudioAnalysisResult = {
  duration: 22.0,
  silences: [
    { start: 5.55, end: 6.35, duration: 0.8 },
    { start: 12.05, end: 12.85, duration: 0.8 },
  ],
  peaks: Array.from({ length: 120 }, (_, i) => {
    const t = (i / 120) * 22.0;
    if ((t >= 5.55 && t <= 6.35) || (t >= 12.05 && t <= 12.85)) {
      return 0.06;
    }
    return Number((0.35 + 0.6 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.19))).toFixed(3));
  }),
};

export async function POST() {
  const userId = await getCurrentUserId();
  if (!userId) return signInRequired();
  try {
    const filename = SAMPLE_FILE;
    const filePath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      await generateSampleDemoVideo(filePath);
    }

    const source: VideoSource = {
      id: "sample_demo",
      userId,
      kind: "sample",
      title: "Content Rewards Clipping Demo (22s)",
      channel: "ClipRewards Sample Studio",
      filePath,
      streamUrl: `/api/media/${encodeURIComponent(filename)}?bucket=uploads`,
      duration: 22.0,
      width: 1280,
      height: 720,
      focusXPercent: 50,
      createdAt: new Date().toISOString(),
    };

    addVideoSource(source);
    return NextResponse.json({
      source: { ...source, filePath: filename },
      cues: DEMO_CUES,
      hooks: DEMO_HOOKS,
      waveform: DEMO_WAVEFORM,
      engine: "Content Rewards Demo",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create sample clip.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

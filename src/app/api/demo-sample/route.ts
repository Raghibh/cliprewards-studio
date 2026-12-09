import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { addVideoSource, UPLOADS_DIR } from "@/lib/store";
import type { CaptionCue, VideoSource, ViralHookCandidate } from "@/lib/types";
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
    start: 5.7,
    end: 8.6,
    text: "The first 3 seconds decide",
    words: [
      { word: "The", start: 5.7, end: 6.0 },
      { word: "first", start: 6.0, end: 6.5 },
      { word: "3", start: 6.5, end: 7.0, emphasis: true },
      { word: "seconds", start: 7.0, end: 7.8, emphasis: true },
      { word: "decide", start: 7.8, end: 8.6 },
    ],
  },
  {
    id: "demo-4",
    start: 8.7,
    end: 11.4,
    text: "if your short hits a million!",
    words: [
      { word: "if", start: 8.7, end: 9.0 },
      { word: "your", start: 9.0, end: 9.4 },
      { word: "short", start: 9.4, end: 9.9 },
      { word: "hits", start: 9.9, end: 10.3 },
      { word: "a", start: 10.3, end: 10.5 },
      { word: "million!", start: 10.5, end: 11.4, emphasis: true },
    ],
  },
  {
    id: "demo-5",
    start: 11.6,
    end: 14.8,
    text: "Use bold line-by-line captions",
    words: [
      { word: "Use", start: 11.6, end: 12.0 },
      { word: "bold", start: 12.0, end: 12.6, emphasis: true },
      { word: "line-by-line", start: 12.6, end: 13.7, emphasis: true },
      { word: "captions", start: 13.7, end: 14.8 },
    ],
  },
  {
    id: "demo-6",
    start: 15.0,
    end: 18.2,
    text: "and watch your CPM skyrocket.",
    words: [
      { word: "and", start: 15.0, end: 15.3 },
      { word: "watch", start: 15.3, end: 15.9 },
      { word: "your", start: 15.9, end: 16.3 },
      { word: "CPM", start: 16.3, end: 17.1, emphasis: true },
      { word: "skyrocket.", start: 17.1, end: 18.2, emphasis: true },
    ],
  },
  {
    id: "demo-7",
    start: 18.4,
    end: 21.6,
    text: "Export in 9:16 and post today!",
    words: [
      { word: "Export", start: 18.4, end: 19.0, emphasis: true },
      { word: "in", start: 19.0, end: 19.3 },
      { word: "9:16", start: 19.3, end: 20.1, emphasis: true },
      { word: "and", start: 20.1, end: 20.4 },
      { word: "post", start: 20.4, end: 20.9 },
      { word: "today!", start: 20.9, end: 21.6 },
    ],
  },
];

const DEMO_HOOKS: ViralHookCandidate[] = [
  {
    id: "demo-hook-1",
    title: "3-Second CPM Secret",
    hookText: "THE 3-SECOND CPM SECRET 🔥",
    start: 0.0,
    end: 18.5,
    score: 94,
    reason: "Strong curiosity opener + clear numeric hook ('3 seconds', 'million') + CPM payoff.",
  },
  {
    id: "demo-hook-2",
    title: "Bold Captions Skyrocket Views",
    hookText: "WHY CAPTIONS 3X YOUR CPM 📈",
    start: 5.7,
    end: 21.6,
    score: 88,
    reason: "Actionable editing advice ideal for Content Rewards creator campaigns.",
  },
];

export async function POST() {
  try {
    const filename = "sample_content_rewards_demo.mp4";
    const filePath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      await generateSampleDemoVideo(filePath);
    }

    const source: VideoSource = {
      id: "sample_demo",
      kind: "sample",
      title: "Content Rewards Clipping Demo (22s)",
      channel: "ClipRewards Sample Studio",
      filePath,
      streamUrl: `/api/media/${encodeURIComponent(filename)}?bucket=uploads`,
      duration: 22.0,
      width: 1280,
      height: 720,
      createdAt: new Date().toISOString(),
    };

    addVideoSource(source);
    return NextResponse.json({
      source,
      cues: DEMO_CUES,
      hooks: DEMO_HOOKS,
      engine: "sample",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create sample clip.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

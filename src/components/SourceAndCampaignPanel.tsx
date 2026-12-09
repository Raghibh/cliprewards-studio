"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  DollarSign,
  Flame,
  Layers,
  Loader2,
  PlayCircle,
  Sparkles,
  Upload,
  Wand2,
  XCircle,
  Youtube,
} from "lucide-react";
import { evaluateCampaignCompliance, SAMPLE_CAMPAIGNS } from "@/lib/campaigns";
import type {
  ContentRewardsCampaign,
  CropMode,
  VideoSource,
  ViralHookCandidate,
} from "@/lib/types";

interface SourceAndCampaignPanelProps {
  source: VideoSource | null;
  brollSource: VideoSource | null;
  cropMode: CropMode;
  onYoutubeSubmit: (url: string) => Promise<void>;
  onDesktopUpload: (file: File, kind?: "desktop" | "broll") => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onTranscribe: (mode: "auto" | "local" | "openai") => Promise<void>;
  isLoadingSource: boolean;
  isTranscribing: boolean;
  transcriptionEngine: string | null;
  openaiConfigured: boolean;
  hooks: ViralHookCandidate[];
  selectedHookIds: string[];
  onToggleHookSelect: (hookId: string) => void;
  onApplyHook: (hook: ViralHookCandidate) => void;
  onBatchExportHooks: () => Promise<void>;
  isBatchExporting: boolean;
  selectedCampaign: ContentRewardsCampaign | null;
  onSelectCampaign: (c: ContentRewardsCampaign | null) => void;
  clipDuration: number;
  hasCaptions: boolean;
  watermarkText: string;
  onChangeWatermark: (val: string) => void;
  hookText: string;
  onChangeHookText: (val: string) => void;
}

export function SourceAndCampaignPanel({
  source,
  brollSource,
  cropMode,
  onYoutubeSubmit,
  onDesktopUpload,
  onLoadDemo,
  onTranscribe,
  isLoadingSource,
  isTranscribing,
  transcriptionEngine,
  openaiConfigured,
  hooks,
  selectedHookIds,
  onToggleHookSelect,
  onApplyHook,
  onBatchExportHooks,
  isBatchExporting,
  selectedCampaign,
  onSelectCampaign,
  clipDuration,
  hasCaptions,
  watermarkText,
  onChangeWatermark,
  hookText,
  onChangeHookText,
}: SourceAndCampaignPanelProps) {
  const [sourceTab, setSourceTab] = useState<"youtube" | "desktop">("youtube");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [transcribeMode, setTranscribeMode] = useState<"auto" | "local" | "openai">("auto");
  const [estimatedViewsK, setEstimatedViewsK] = useState(250);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const brollInputRef = useRef<HTMLInputElement | null>(null);

  const compliance = evaluateCampaignCompliance(
    clipDuration,
    hasCaptions,
    watermarkText,
    selectedCampaign
  );

  const cpmRate = selectedCampaign?.cpmUsd ?? 1.75;
  const estimatedPayoutUsd = Math.min(
    selectedCampaign?.maxPayoutUsd ?? 2500,
    Math.round(estimatedViewsK * cpmRate)
  );

  return (
    <div className="space-y-4">
      {/* 1. Video Source Input Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">1. Video Source</h2>
          <button
            type="button"
            disabled={isLoadingSource}
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/20 disabled:opacity-50 cursor-pointer"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            <span>Load 22s Demo</span>
          </button>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setSourceTab("youtube")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition cursor-pointer ${
              sourceTab === "youtube"
                ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Youtube className="h-3.5 w-3.5" />
            <span>YouTube Link</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab("desktop")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition cursor-pointer ${
              sourceTab === "desktop"
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Desktop File</span>
          </button>
        </div>

        {sourceTab === "youtube" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (youtubeUrl.trim()) onYoutubeSubmit(youtubeUrl.trim());
            }}
            className="space-y-2"
          >
            <input
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=..."
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={isLoadingSource || !youtubeUrl.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
            >
              {isLoadingSource ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Youtube className="h-3.5 w-3.5 text-rose-600" />
              )}
              <span>{isLoadingSource ? "Fetching Video..." : "Import YouTube Video"}</span>
            </button>
          </form>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              const f = e.dataTransfer.files?.[0];
              if (f) onDesktopUpload(f, "desktop");
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition ${
              isDraggingFile
                ? "border-cyan-400 bg-cyan-500/10"
                : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.mkv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onDesktopUpload(f, "desktop");
              }}
            />
            {isLoadingSource ? (
              <Loader2 className="mb-2 h-6 w-6 animate-spin text-cyan-400" />
            ) : (
              <Upload className="mb-2 h-6 w-6 text-cyan-400" />
            )}
            <p className="text-xs font-semibold text-white">
              Drop MP4, MOV, or WEBM here
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              or click to browse from your desktop
            </p>
          </div>
        )}

        {/* Optional Split-Screen B-Roll Uploader */}
        {cropMode === "split" && (
          <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
                <Layers className="h-3.5 w-3.5" />
                Split-Screen Bottom B-Roll
              </span>
              <button
                type="button"
                onClick={() => brollInputRef.current?.click()}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                {brollSource ? "Replace B-Roll" : "Upload Gameplay / B-Roll"}
              </button>
              <input
                ref={brollInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.mkv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onDesktopUpload(f, "broll");
                }}
              />
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              {brollSource
                ? `Loaded: ${brollSource.title} (${brollSource.duration.toFixed(1)}s)`
                : "Optional — leaves smooth procedural gradient motion underneath if omitted."}
            </p>
          </div>
        )}

        {/* Active Video Summary + Auto-Transcribe CTA */}
        {source && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950 p-3">
            <p className="truncate text-xs font-bold text-white">{source.title}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {source.channel} • {source.duration.toFixed(1)}s • {source.width}×{source.height}
            </p>

            <div className="mt-2.5 flex items-center gap-2">
              <select
                value={transcribeMode}
                onChange={(e) =>
                  setTranscribeMode(e.target.value as "auto" | "local" | "openai")
                }
                className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 outline-none"
                title="Choose Whisper transcription engine"
              >
                <option value="auto">
                  Auto ({openaiConfigured ? "OpenAI Cloud" : "Local Whisper Free"})
                </option>
                <option value="local">Local Whisper (Free / Offline)</option>
                <option value="openai" disabled={!openaiConfigured}>
                  OpenAI Whisper API {!openaiConfigured ? "(Set Key)" : ""}
                </option>
              </select>

              <button
                type="button"
                disabled={isTranscribing}
                onClick={() => onTranscribe(transcribeMode)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>{isTranscribing ? "Transcribing..." : "Generate Captions"}</span>
              </button>
            </div>
            {transcriptionEngine && (
              <p className="mt-1.5 text-[10px] text-emerald-400">
                ✓ Captions generated via {transcriptionEngine}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 2. AI Viral Hook Finder + Multi-Clip Batch Export */}
      {hooks.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-orange-400" />
              <h2 className="text-sm font-bold text-white">AI Viral Hook Finder</h2>
            </div>
            {selectedHookIds.length > 0 && (
              <button
                type="button"
                disabled={isBatchExporting}
                onClick={onBatchExportHooks}
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {isBatchExporting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>
                  {isBatchExporting
                    ? "Batch Rendering..."
                    : `Batch Export (${selectedHookIds.length})`}
                </span>
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {hooks.map((h) => {
              const checked = selectedHookIds.includes(h.id);
              return (
                <div
                  key={h.id}
                  className={`rounded-xl border p-3 transition ${
                    checked
                      ? "border-amber-400/70 bg-amber-400/10"
                      : "border-slate-800 bg-slate-950/80 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleHookSelect(h.id)}
                        className="h-3.5 w-3.5 rounded accent-amber-400 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-white">{h.title}</span>
                    </label>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                      Score {h.score}/100
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{h.reason}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-400">
                      {h.start.toFixed(1)}s – {h.end.toFixed(1)}s (
                      {(h.end - h.start).toFixed(1)}s)
                    </span>
                    <button
                      type="button"
                      onClick={() => onApplyHook(h)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 font-semibold text-amber-300 hover:bg-slate-700 cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      Load Clip
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Content Rewards Campaign Mode & CPM Estimator */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">
              Content Rewards Campaign Mode
            </h2>
          </div>
          <a
            href="https://contentrewards.com/"
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-medium text-amber-300 hover:underline"
          >
            contentrewards.com ↗
          </a>
        </div>

        <select
          value={selectedCampaign?.id || ""}
          onChange={(e) => {
            const found =
              SAMPLE_CAMPAIGNS.find((c) => c.id === e.target.value) || null;
            onSelectCampaign(found);
            if (found) {
              onChangeWatermark(found.requiredWatermark);
            }
          }}
          className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
        >
          <option value="">Custom / Freeform Clip</option>
          {SAMPLE_CAMPAIGNS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.brand} — ${c.cpmUsd.toFixed(2)} CPM ({c.minDurationSec}s-
              {c.maxDurationSec}s)
            </option>
          ))}
        </select>

        <div className="space-y-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Top Opening Hook Banner (first 4.5s)
            </label>
            <input
              type="text"
              placeholder="e.g. WAIT UNTIL THE END 😱"
              value={hookText}
              onChange={(e) => onChangeHookText(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-600 outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Campaign Tag / Handle Watermark
            </label>
            <input
              type="text"
              placeholder="@YourHandle or Campaign Tag"
              value={watermarkText}
              onChange={(e) => onChangeWatermark(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-600 outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-300">
            Campaign Readiness Checklist
          </p>
          {compliance.checks.map((chk) => (
            <div key={chk.label} className="flex items-center gap-2 text-[11px]">
              {chk.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              )}
              <span className={chk.ok ? "text-slate-300" : "text-amber-300"}>
                {chk.label}
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              Projected Views:{" "}
              <strong className="text-white">{estimatedViewsK}k</strong>
            </span>
            <span className="font-bold text-emerald-400">
              Est. Payout: ${estimatedPayoutUsd.toLocaleString()}
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={1000}
            step={10}
            value={estimatedViewsK}
            onChange={(e) => setEstimatedViewsK(Number(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <p className="mt-1 text-[10px] text-slate-400">
            Calculated at ${cpmRate.toFixed(2)} per 1,000 views
            {selectedCampaign ? ` (capped at $${selectedCampaign.maxPayoutUsd})` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

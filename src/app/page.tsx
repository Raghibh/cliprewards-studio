"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Scissors,
  Sparkles,
} from "lucide-react";
import { AccountModal } from "@/components/AccountModal";
import { CaptionEditorPanel } from "@/components/CaptionEditorPanel";
import { Navbar } from "@/components/Navbar";
import { SourceAndCampaignPanel } from "@/components/SourceAndCampaignPanel";
import { UpgradeModal } from "@/components/UpgradeModal";
import { VerticalPreviewPlayer } from "@/components/VerticalPreviewPlayer";
import { VideoAssemblerWorkspace } from "@/components/VideoAssemblerWorkspace";
import { WaveformTimeline } from "@/components/WaveformTimeline";
import { getAvailableClipQuota } from "@/lib/billing";
import { CAPTION_PRESETS } from "@/lib/presets";
import type {
  AudioAnalysisResult,
  CaptionCue,
  CaptionStyleConfig,
  ContentRewardsCampaign,
  CropMode,
  ExportedClipRecord,
  UserBillingState,
  UserProfile,
  VideoSource,
  ViralHookCandidate,
} from "@/lib/types";

export default function ClipStudioPage() {
  const [studioTab, setStudioTab] = useState<"clipper" | "assembler">("clipper");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [billing, setBilling] = useState<UserBillingState | null>(null);
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [openaiConfigured, setOpenaiConfigured] = useState(false);

  const [source, setSource] = useState<VideoSource | null>(null);
  const [brollSource, setBrollSource] = useState<VideoSource | null>(null);
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [hooks, setHooks] = useState<ViralHookCandidate[]>([]);
  const [selectedHookIds, setSelectedHookIds] = useState<string[]>([]);
  const [transcriptionEngine, setTranscriptionEngine] = useState<string | null>(null);
  const [waveform, setWaveform] = useState<AudioAnalysisResult | null>(null);
  const [removeSilences, setRemoveSilences] = useState(false);

  const [clipTitle, setClipTitle] = useState("Viral Short #1");
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(20);
  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(
    null
  );

  const [styleConfig, setStyleConfig] = useState<CaptionStyleConfig>(
    CAPTION_PRESETS[0].style
  );
  const [cropMode, setCropMode] = useState<CropMode>("blur");
  const [focusXPercent, setFocusXPercent] = useState(50);
  const [hookText, setHookText] = useState("");
  const [watermarkText, setWatermarkText] = useState("");
  const [selectedCampaign, setSelectedCampaign] =
    useState<ContentRewardsCampaign | null>(null);

  const [isLoadingSource, setIsLoadingSource] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);
  const [isFaceTracking, setIsFaceTracking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isBatchExporting, setIsBatchExporting] = useState(false);

  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<ExportedClipRecord | null>(null);
  const [exportsList, setExportsList] = useState<ExportedClipRecord[]>([]);

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | undefined>(undefined);
  const [accountOpen, setAccountOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const [billRes, healthRes] = await Promise.all([
        fetch("/api/billing"),
        fetch("/api/health"),
      ]);
      if (billRes.ok) {
        const bData = await billRes.json();
        setUser(bData.user || null);
        setBilling(bData.billing);
        setBillingEnabled(Boolean(bData.billingEnabled));
        setExportsList(bData.exports || []);
        setStripeConfigured(Boolean(bData.stripeConfigured));
        if (!bData.user) setAccountOpen(true);
      }
      if (healthRes.ok) {
        const hData = await healthRes.json();
        setOpenaiConfigured(Boolean(hData.capabilities?.openaiConfigured));
      }
    } catch {
      // ignore initial fetch transient errors
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const handleSeek = useCallback((time: number) => {
    setSeekRequest((prev) => ({ time, seq: (prev?.seq || 0) + 1 }));
    setCurrentTime(time);
  }, []);

  const analyzeAudioForSource = async (sourceId: string) => {
    setIsAnalyzingAudio(true);
    try {
      const res = await fetch("/api/waveform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, minSilence: 0.6, bins: 120 }),
      });
      if (res.ok) {
        const wf = (await res.json()) as AudioAnalysisResult;
        setWaveform(wf);
      }
    } catch {
      // optional waveform enrichment
    } finally {
      setIsAnalyzingAudio(false);
    }
  };

  const applyLoadedSource = (loaded: VideoSource) => {
    setSource(loaded);
    setClipTitle(loaded.title.slice(0, 60));
    const maxEnd = loaded.duration > 0 ? Math.min(loaded.duration, 45) : 25;
    setStartTime(0);
    setEndTime(Number(maxEnd.toFixed(1)));
    setCurrentTime(0);
    setFocusXPercent(loaded.focusXPercent ?? 50);
    setStatusError(null);
    setStatusInfo(null);
    setLastExport(null);
  };

  const handleYoutubeSubmit = async (url: string) => {
    setIsLoadingSource(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "YouTube import failed.");
      applyLoadedSource(data.source);
      setCues([]);
      setHooks([]);
      setSelectedHookIds([]);
      setTranscriptionEngine(null);
      setWaveform(null);
      analyzeAudioForSource(data.source.id);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Failed to import YouTube video.");
    } finally {
      setIsLoadingSource(false);
    }
  };

  const handleDesktopUpload = async (
    file: File,
    kind: "desktop" | "broll" = "desktop"
  ) => {
    setIsLoadingSource(true);
    setStatusError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", kind);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed.");

      if (kind === "broll") {
        setBrollSource(data.source);
        setCropMode("split");
        setStatusInfo(`Loaded Split-Screen B-Roll: ${data.source.title}`);
      } else {
        applyLoadedSource(data.source);
        setCues([]);
        setHooks([]);
        setSelectedHookIds([]);
        setTranscriptionEngine(null);
        setWaveform(null);
        analyzeAudioForSource(data.source.id);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Desktop upload failed.");
    } finally {
      setIsLoadingSource(false);
    }
  };

  const handleLoadDemo = async () => {
    setIsLoadingSource(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/demo-sample", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load demo clip.");
      applyLoadedSource(data.source);
      setCues(data.cues || []);
      setHooks(data.hooks || []);
      setSelectedHookIds((data.hooks || []).map((h: ViralHookCandidate) => h.id));
      setWaveform(data.waveform || null);
      setTranscriptionEngine(data.engine || "Content Rewards Demo");
      if (data.hooks?.[0]) {
        setStartTime(data.hooks[0].start);
        setEndTime(data.hooks[0].end);
        setHookText(data.hooks[0].hookText);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Failed to load demo.");
    } finally {
      setIsLoadingSource(false);
    }
  };

  const handleTranscribe = async (mode: "auto" | "local" | "openai") => {
    if (!source) return;
    setIsTranscribing(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: source.id,
          mode,
          whisperModel: "base",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Transcription failed.");
      setCues(data.cues || []);
      setHooks(data.hooks || []);
      setSelectedHookIds((data.hooks || []).slice(0, 2).map((h: ViralHookCandidate) => h.id));
      if (data.waveform) setWaveform(data.waveform);
      setTranscriptionEngine(data.engine || mode);
      if (data.hooks?.[0]) {
        setStartTime(data.hooks[0].start);
        setEndTime(data.hooks[0].end);
        setHookText(data.hooks[0].hookText);
        handleSeek(data.hooks[0].start);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Transcription failed.");
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleAutoFaceTrack = async () => {
    if (!source) return;
    setIsFaceTracking(true);
    setStatusError(null);
    try {
      const res = await fetch("/api/face-track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: source.id,
          start: startTime,
          end: endTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Face tracking failed.");
      setFocusXPercent(data.focusXPercent ?? 50);
      setStatusInfo(
        data.facesDetected > 0
          ? `Face-tracked speaker across ${data.facesDetected} samples → centered at ${data.focusXPercent}% (${data.engine}).`
          : data.note || `Speaker crop centered at ${data.focusXPercent}% (${data.engine}).`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Face tracking failed.");
    } finally {
      setIsFaceTracking(false);
    }
  };

  const handleApplyHook = (hook: ViralHookCandidate) => {
    setStartTime(hook.start);
    setEndTime(hook.end);
    setHookText(hook.hookText);
    setClipTitle(hook.title);
    handleSeek(hook.start);
  };

  const handleToggleHookSelect = (hookId: string) => {
    setSelectedHookIds((prev) =>
      prev.includes(hookId) ? prev.filter((id) => id !== hookId) : [...prev, hookId]
    );
  };

  const handleExportClip = async () => {
    if (!source) return;
    const quota = billing ? getAvailableClipQuota(billing) : null;
    if (billingEnabled && quota && !quota.canExport) {
      setUpgradeReason(
        "You have used all 10 free starter clips! Top up credits or activate a Monthly/Yearly subscription to keep exporting."
      );
      setUpgradeOpen(true);
      return;
    }

    setIsExporting(true);
    setStatusError(null);
    setStatusInfo(null);
    try {
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: source.id,
          brollSourceId: brollSource?.id,
          title: clipTitle.trim() || "Vertical Clip",
          startTime,
          endTime,
          cues,
          style: styleConfig,
          hookText,
          watermarkText,
          cropMode,
          focusXPercent,
          removeSilences,
          silences: waveform?.silences || [],
          campaignId: selectedCampaign?.id,
        }),
      });
      const data = await res.json();
      if (res.status === 402 || data.code === "OUT_OF_CREDITS") {
        if (data.billing) setBilling(data.billing);
        setUpgradeReason(data.error);
        setUpgradeOpen(true);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Render failed.");
      setBilling(data.billing);
      setLastExport(data.exportRecord);
      setExportsList((prev) => [data.exportRecord, ...prev].slice(0, 20));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Clip render failed.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleBatchExportHooks = async () => {
    if (!source || selectedHookIds.length === 0) return;
    const chosenHooks = hooks.filter((h) => selectedHookIds.includes(h.id));
    if (chosenHooks.length === 0) return;

    const quota = billing ? getAvailableClipQuota(billing) : null;
    if (billingEnabled && quota && !quota.isUnlimited && quota.totalRemaining < chosenHooks.length) {
      setUpgradeReason(
        `Batch exporting ${chosenHooks.length} clips requires ${chosenHooks.length} credits (you have ${quota.totalRemaining} left).`
      );
      setUpgradeOpen(true);
      return;
    }

    setIsBatchExporting(true);
    setStatusError(null);
    setStatusInfo(null);
    try {
      const res = await fetch("/api/render-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: source.id,
          brollSourceId: brollSource?.id,
          cropMode,
          focusXPercent,
          removeSilences,
          silences: waveform?.silences || [],
          watermarkText,
          campaignId: selectedCampaign?.id,
          cues,
          style: styleConfig,
          clips: chosenHooks.map((h) => ({
            title: h.title,
            startTime: h.start,
            endTime: h.end,
            hookText: h.hookText,
          })),
        }),
      });
      const data = await res.json();
      if (res.status === 402 || data.code === "OUT_OF_CREDITS") {
        if (data.billing) setBilling(data.billing);
        setUpgradeReason(data.error);
        setUpgradeOpen(true);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Batch export failed.");
      setBilling(data.billing);
      if (data.exported?.length) {
        setLastExport(data.exported[0]);
        setExportsList((prev) => [...data.exported, ...prev].slice(0, 20));
        setStatusInfo(`Batch exported ${data.exported.length} clips! Ready in Recent Rendered Clips.`);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Batch export failed.");
    } finally {
      setIsBatchExporting(false);
    }
  };

  const maxSourceDuration = Math.max(5, source?.duration || 60);
  const clipDuration = Math.max(0, endTime - startTime);

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-100">
      <Navbar
        billing={billing}
        user={user}
        billingEnabled={billingEnabled}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenUpgrade={() => {
          setUpgradeReason(undefined);
          setUpgradeOpen(true);
        }}
      />

      <main className="mx-auto max-w-[1480px] px-4 py-5 sm:px-6">
        {/* Studio Mode Switcher */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => setStudioTab("clipper")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
                studioTab === "clipper"
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>ClipRewards Clipper (YouTube / Desktop)</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioTab("assembler")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
                studioTab === "assembler"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Video Assembler (Sequence + Free Voiceover)</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-400">
            {studioTab === "clipper"
              ? "Clip YouTube or desktop videos with face-tracking, waveform silence removal & viral hooks"
              : "Stitch Flow MP4s/images + free edge-tts voiceover + auto-ducking music in 9:16 or 16:9"}
          </span>
        </div>

        {studioTab === "assembler" ? (
          <VideoAssemblerWorkspace
            billing={billing}
            billingEnabled={billingEnabled}
            onBillingUpdated={(updated) => setBilling(updated)}
            onExportedRecord={(rec) =>
              setExportsList((prev) => [rec, ...prev].slice(0, 20))
            }
            onRequireUpgrade={(reason) => {
              setUpgradeReason(reason);
              setUpgradeOpen(true);
            }}
          />
        ) : (
          <>
            {statusError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{statusError}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              className="text-rose-300 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {statusInfo && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200">
            <span>{statusInfo}</span>
            <button
              type="button"
              onClick={() => setStatusInfo(null)}
              className="text-cyan-300 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {lastExport && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Exported <strong>{lastExport.title}</strong> ({lastExport.duration.toFixed(1)}s •{" "}
                {(lastExport.sizeBytes / (1024 * 1024)).toFixed(2)} MB) with burned-in 9:16 captions!
              </span>
            </div>
            <a
              href={lastExport.downloadUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 font-bold text-slate-950 hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download MP4</span>
            </a>
          </div>
        )}

        {/* 3-Column Interactive Studio */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Video Source + Batch AI Hook Finder + Content Rewards Campaign */}
          <section className="lg:col-span-4">
            <SourceAndCampaignPanel
              source={source}
              brollSource={brollSource}
              cropMode={cropMode}
              onYoutubeSubmit={handleYoutubeSubmit}
              onDesktopUpload={handleDesktopUpload}
              onLoadDemo={handleLoadDemo}
              onTranscribe={handleTranscribe}
              isLoadingSource={isLoadingSource}
              isTranscribing={isTranscribing}
              transcriptionEngine={transcriptionEngine}
              openaiConfigured={openaiConfigured}
              hooks={hooks}
              selectedHookIds={selectedHookIds}
              onToggleHookSelect={handleToggleHookSelect}
              onApplyHook={handleApplyHook}
              onBatchExportHooks={handleBatchExportHooks}
              isBatchExporting={isBatchExporting}
              selectedCampaign={selectedCampaign}
              onSelectCampaign={setSelectedCampaign}
              clipDuration={clipDuration}
              hasCaptions={cues.length > 0}
              watermarkText={watermarkText}
              onChangeWatermark={setWatermarkText}
              hookText={hookText}
              onChangeHookText={setHookText}
            />
          </section>

          {/* Center: 9:16 Live Preview + Waveform + Trim & Export */}
          <section className="lg:col-span-4 flex flex-col items-center gap-4">
            <VerticalPreviewPlayer
              source={source}
              brollSource={brollSource}
              cues={cues}
              styleConfig={styleConfig}
              onChangeStyle={setStyleConfig}
              startTime={startTime}
              endTime={endTime}
              currentTime={currentTime}
              onTimeUpdate={setCurrentTime}
              seekRequest={seekRequest}
              hookText={hookText}
              watermarkText={watermarkText}
              cropMode={cropMode}
              onChangeCropMode={setCropMode}
              focusXPercent={focusXPercent}
              onChangeFocusX={setFocusXPercent}
              onAutoFaceTrack={handleAutoFaceTrack}
              isFaceTracking={isFaceTracking}
              removeSilences={removeSilences}
              silences={waveform?.silences || []}
            />

            <WaveformTimeline
              duration={source?.duration || 22}
              startTime={startTime}
              endTime={endTime}
              currentTime={currentTime}
              waveform={waveform}
              removeSilences={removeSilences}
              onToggleRemoveSilences={() => setRemoveSilences((v) => !v)}
              onAnalyzeAudio={() => source && analyzeAudioForSource(source.id)}
              isAnalyzingAudio={isAnalyzingAudio}
              onSeek={handleSeek}
              disabled={!source}
            />

            {/* Clip Trimmer & Export Box */}
            <div className="w-full max-w-[360px] rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Scissors className="h-3.5 w-3.5 text-amber-400" />
                  <span>Clip Trim Range</span>
                </div>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                  {clipDuration.toFixed(1)}s
                </span>
              </div>

              <input
                type="text"
                value={clipTitle}
                onChange={(e) => setClipTitle(e.target.value)}
                placeholder="Clip title..."
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
              />

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Start</span>
                    <span className="font-mono text-white">{startTime.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, endTime - 1)}
                    step={0.2}
                    value={startTime}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setStartTime(val);
                      handleSeek(val);
                    }}
                    className="w-full accent-amber-400"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>End</span>
                    <span className="font-mono text-white">{endTime.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(maxSourceDuration, startTime + 1)}
                    max={maxSourceDuration}
                    step={0.2}
                    value={endTime}
                    onChange={(e) => setEndTime(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!source || isExporting || isBatchExporting}
                onClick={handleExportClip}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {isExporting
                    ? "Rendering 9:16 MP4..."
                    : billingEnabled
                    ? "Export 9:16 Clip (1 Credit)"
                    : "Export 9:16 Clip (Free)"}
                </span>
              </button>
            </div>
          </section>

          {/* Right: Interactive Line-by-Line Caption Editor + Exports History */}
          <section className="lg:col-span-4 flex flex-col gap-4">
            <CaptionEditorPanel
              cues={cues}
              onChangeCues={setCues}
              styleConfig={styleConfig}
              onChangeStyle={setStyleConfig}
              currentTime={currentTime}
              startTime={startTime}
              endTime={endTime}
              onSeek={handleSeek}
            />

            {exportsList.length > 0 && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="mb-2.5 flex items-center gap-2">
                  <Film className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Recent Rendered Clips ({exportsList.length})
                  </h3>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {exportsList.slice(0, 8).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {item.title}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {item.duration.toFixed(1)}s •{" "}
                          {(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                          {item.cropMode ? ` • ${item.cropMode}` : ""}
                        </p>
                      </div>
                      <a
                        href={item.downloadUrl}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-slate-700 shrink-0"
                      >
                        <Download className="h-3 w-3" />
                        MP4
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
          </>
        )}
      </main>

      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        billing={billing}
        stripeConfigured={stripeConfigured}
        onPurchased={(updated) => setBilling(updated)}
        reasonMessage={upgradeReason}
      />

      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={user}
        onAuthChange={({ user: nextUser, billing: nextBilling }) => {
          setUser(nextUser);
          setBilling(nextBilling);
          loadBootstrap();
        }}
      />

      <footer className="mt-10 border-t border-slate-800/80 py-5 text-center text-xs text-slate-500">
        Open-source AI Video Clipper &amp; Assembler — Built by{" "}
        <a
          href="https://automateunit.com"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-amber-300 hover:underline"
        >
          AutomateUnit
        </a>{" "}
        • Custom AI Pipelines, n8n Automation &amp; High-Speed Web/Shopify Engineering
      </footer>
    </div>
  );
}

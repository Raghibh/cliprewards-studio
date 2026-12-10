"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Film,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Monitor,
  Move,
  Music,
  Pause,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { CaptionEditorPanel } from "@/components/CaptionEditorPanel";
import { CAPTION_PRESETS } from "@/lib/presets";
import type {
  AssemblerAsset,
  CaptionCue,
  CaptionStyleConfig,
  ExportAspect,
  ExportedClipRecord,
  UserBillingState,
} from "@/lib/types";

const EDGE_VOICES = [
  { id: "en-US-AndrewMultilingualNeural", label: "Andrew (US — Warm Tech Creator)" },
  { id: "en-US-AvaMultilingualNeural", label: "Ava (US — Crisp & Engaging)" },
  { id: "en-GB-RyanNeural", label: "Ryan (UK — Studio Male)" },
  { id: "en-US-BrianNeural", label: "Brian (US — Deep Narrator)" },
  { id: "en-US-EmmaMultilingualNeural", label: "Emma (US — Energetic Female)" },
  { id: "en-GB-SoniaNeural", label: "Sonia (UK — Clear Female)" },
];

const SAMPLE_TECH_SCRIPT =
  "TipzzNTrickz and AutomateUnit just made n8n workflows effortless. Drop your clips, hit generate, and publish studio shorts in minutes!";

interface VideoAssemblerWorkspaceProps {
  billing: UserBillingState | null;
  billingEnabled?: boolean;
  onBillingUpdated: (billing: UserBillingState) => void;
  onExportedRecord: (record: ExportedClipRecord) => void;
  onRequireUpgrade: (reason: string) => void;
}

export function VideoAssemblerWorkspace({
  billing,
  billingEnabled = false,
  onBillingUpdated,
  onExportedRecord,
  onRequireUpgrade,
}: VideoAssemblerWorkspaceProps) {
  const [title, setTitle] = useState("TipzzNTrickz Short");
  const [aspect, setAspect] = useState<ExportAspect>("9:16");
  const [sequence, setSequence] = useState<AssemblerAsset[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [crossfadeSec, setCrossfadeSec] = useState(0.35);

  const [scriptText, setScriptText] = useState(SAMPLE_TECH_SCRIPT);
  const [voice, setVoice] = useState(EDGE_VOICES[0].id);
  const [speed, setSpeed] = useState(1.05);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string>("");
  const [voiceoverPath, setVoiceoverPath] = useState<string>("");
  const [voiceoverDuration, setVoiceoverDuration] = useState<number>(0);

  const [musicAsset, setMusicAsset] = useState<AssemblerAsset | null>(null);
  const [musicVolume, setMusicVolume] = useState(0.22);
  const [ducking, setDucking] = useState(true);

  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [styleConfig, setStyleConfig] = useState<CaptionStyleConfig>(
    CAPTION_PRESETS[0].style
  );
  const [hookText, setHookText] = useState("");
  const [watermarkText, setWatermarkText] = useState("");

  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [isAssembling, setIsAssembling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<ExportedClipRecord | null>(null);

  // Live synced preview state
  const [previewTime, setPreviewTime] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const clipInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);

  const rawSeqDuration = useMemo(() => {
    if (sequence.length === 0) return 0;
    const sum = sequence.reduce((acc, s) => acc + (s.duration || 4), 0);
    return Math.max(1, sum - Math.max(0, sequence.length - 1) * crossfadeSec);
  }, [sequence, crossfadeSec]);

  const targetDuration = voiceoverDuration > 0 ? voiceoverDuration : Math.max(4, rawSeqDuration);

  // Map previewTime into the active visual item in the sequence (looping if shorter)
  const activeVisual = useMemo(() => {
    if (sequence.length === 0) return null;
    const total = Math.max(0.5, rawSeqDuration);
    let t = previewTime % total;
    for (let i = 0; i < sequence.length; i++) {
      const segDur = Math.max(0.8, sequence[i].duration || 4);
      if (t <= segDur || i === sequence.length - 1) {
        return { asset: sequence[i], index: i };
      }
      t -= Math.max(0.4, segDur - crossfadeSec);
    }
    return { asset: sequence[0], index: 0 };
  }, [sequence, previewTime, rawSeqDuration, crossfadeSec]);

  const activeCue = useMemo(
    () => cues.find((c) => previewTime >= c.start && previewTime <= c.end) || null,
    [cues, previewTime]
  );

  // Playback timer when previewing without voiceover audio element
  useEffect(() => {
    if (!isPreviewPlaying || voiceoverUrl) return;
    const interval = setInterval(() => {
      setPreviewTime((prev) => {
        const next = prev + 0.08;
        return next >= targetDuration ? 0 : next;
      });
    }, 80);
    return () => clearInterval(interval);
  }, [isPreviewPlaying, voiceoverUrl, targetDuration]);

  const handleUploadClips = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploadingAsset(true);
    setError(null);
    try {
      const uploaded: AssemblerAsset[] = [];
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/assembler/upload-asset", {
          method: "POST",
          body: form,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Failed to upload ${file.name}`);
        if (data.asset.kind === "audio") {
          setMusicAsset(data.asset);
        } else {
          uploaded.push(data.asset);
        }
      }
      if (uploaded.length > 0) {
        setSequence((prev) => [...prev, ...uploaded]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Asset upload failed.");
    } finally {
      setIsUploadingAsset(false);
    }
  };

  const handleUploadMusic = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingAsset(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/assembler/upload-asset", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Music upload failed.");
      if (data.asset.kind !== "audio") {
        throw new Error("Please upload an MP3, WAV, or M4A audio track.");
      }
      setMusicAsset(data.asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Music upload failed.");
    } finally {
      setIsUploadingAsset(false);
    }
  };

  const handleGenerateTts = async () => {
    if (!scriptText.trim()) return;
    setIsGeneratingTts(true);
    setError(null);
    try {
      const res = await fetch("/api/assembler/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: scriptText.trim(),
          voice,
          speed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voiceover generation failed.");
      setVoiceoverUrl(data.audioUrl);
      setVoiceoverPath(data.filePath);
      setVoiceoverDuration(data.duration);
      setCues(data.cues || []);
      setPreviewTime(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voiceover generation failed.");
    } finally {
      setIsGeneratingTts(false);
    }
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= sequence.length || from === to) return;
    setSequence((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const togglePreviewPlay = async () => {
    if (isPreviewPlaying) {
      voAudioRef.current?.pause();
      bgmAudioRef.current?.pause();
      setIsPreviewPlaying(false);
      return;
    }

    if (voAudioRef.current && voiceoverUrl) {
      voAudioRef.current.currentTime = previewTime >= targetDuration ? 0 : previewTime;
      await voAudioRef.current.play();
    }
    if (bgmAudioRef.current && musicAsset) {
      bgmAudioRef.current.volume = ducking ? Math.max(0.05, musicVolume * 0.45) : musicVolume;
      bgmAudioRef.current.play().catch(() => {});
    }
    setIsPreviewPlaying(true);
  };

  const handleSeek = (time: number) => {
    const clamped = Math.max(0, Math.min(targetDuration, time));
    setPreviewTime(clamped);
    if (voAudioRef.current && voiceoverUrl) {
      voAudioRef.current.currentTime = clamped;
    }
  };

  const handleAssembleExport = async () => {
    if (sequence.length === 0) {
      setError("Please upload at least one Flow MP4 clip or image first.");
      return;
    }
    if (
      billingEnabled &&
      billing &&
      billing.plan !== "studio_monthly" &&
      billing.plan !== "studio_yearly" &&
      billing.freeClipsRemaining + billing.monthlyAllowanceRemaining + billing.creditsBalance <= 0
    ) {
      onRequireUpgrade(
        "You have used all 10 free starter exports! Buy credits or activate a subscription to export."
      );
      return;
    }

    setIsAssembling(true);
    setError(null);
    try {
      const res = await fetch("/api/assembler/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "AI Assembled Video",
          aspect,
          crossfadeSec,
          clips: sequence.map((s) => ({
            path: s.filePath,
            kind: s.kind === "image" ? "image" : "video",
            duration: s.duration,
          })),
          voiceoverPath,
          musicPath: musicAsset?.filePath || "",
          musicVolume,
          ducking,
          hookText,
          watermarkText,
          cues,
          style: styleConfig,
        }),
      });
      const data = await res.json();
      if (res.status === 402 || data.code === "OUT_OF_CREDITS") {
        if (data.billing) onBillingUpdated(data.billing);
        onRequireUpgrade(data.error);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Assembly failed.");
      onBillingUpdated(data.billing);
      setLastExport(data.exportRecord);
      onExportedRecord(data.exportRecord);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assembly render failed.");
    } finally {
      setIsAssembling(false);
    }
  };

  const handleCaptionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingCaption(true);
  };

  const handleCaptionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCaption || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const rawX = Math.round(Math.max(15, Math.min(85, ((e.clientX - rect.left) / rect.width) * 100)));
    const rawY = Math.round(Math.max(14, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100)));
    const snappedX = Math.abs(rawX - 50) <= 3 ? 50 : rawX;
    setStyleConfig((prev) => ({ ...prev, xPercent: snappedX, yPercent: rawY }));
  };

  const handleCaptionPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCaption) return;
    setIsDraggingCaption(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const previewFontSize =
    aspect === "9:16"
      ? Math.max(13, Math.round(styleConfig.fontSize * 0.27))
      : Math.max(12, Math.round(styleConfig.fontSize * 0.22));

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-300 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {lastExport && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Assembled <strong>{lastExport.title}</strong> ({lastExport.duration.toFixed(1)}s •{" "}
              {(lastExport.sizeBytes / (1024 * 1024)).toFixed(2)} MB) with script-synced captions!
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

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: Multi-Clip Sequence + Edge-TTS + Background Music */}
        <div className="lg:col-span-4 space-y-4">
          {/* 1. Multi-Clip Sequence Builder */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white">
                  1. Clip & Image Sequence
                </h2>
              </div>
              <button
                type="button"
                disabled={isUploadingAsset}
                onClick={() => clipInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {isUploadingAsset ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Add Clips / Images</span>
              </button>
              <input
                ref={clipInputRef}
                type="file"
                multiple
                accept="video/*,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleUploadClips(e.target.files)}
              />
            </div>

            {sequence.length === 0 ? (
              <div
                onClick={() => clipInputRef.current?.click()}
                className="cursor-pointer rounded-xl border-2 border-dashed border-slate-800 bg-slate-950/60 p-5 text-center hover:border-slate-700"
              >
                <Upload className="mx-auto mb-2 h-6 w-6 text-amber-400" />
                <p className="text-xs font-semibold text-white">
                  Upload Flow .mp4 clips, screen recordings, or images
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Drag to reorder • Images get smooth Ken Burns pan/zoom
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {sequence.map((item, idx) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null) {
                        moveItem(dragIndex, idx);
                        setDragIndex(null);
                      }
                    }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-xs hover:border-amber-400/40"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="h-4 w-4 text-slate-500 cursor-grab shrink-0" />
                      {item.kind === "image" ? (
                        <ImageIcon className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      ) : (
                        <Film className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {idx + 1}. {item.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {item.kind === "image"
                            ? "Ken Burns Pan/Zoom"
                            : `${item.duration.toFixed(1)}s Video`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.kind === "image" && (
                        <input
                          type="number"
                          min={2}
                          max={20}
                          step={0.5}
                          value={item.duration}
                          onChange={(e) => {
                            const d = Math.max(2, Number(e.target.value) || 4);
                            setSequence((prev) =>
                              prev.map((p) => (p.id === item.id ? { ...p, duration: d } : p))
                            );
                          }}
                          className="w-12 rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-center text-white"
                          title="Image duration (seconds)"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => moveItem(idx, idx - 1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, idx + 1)}
                        disabled={idx === sequence.length - 1}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSequence((prev) => prev.filter((p) => p.id !== item.id))
                        }
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-slate-400">
                Crossfade: <strong className="text-white">{crossfadeSec.toFixed(2)}s</strong>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={crossfadeSec}
                onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                className="w-36 accent-amber-400"
              />
            </div>

            {sequence.length > 0 && voiceoverDuration > 0 && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                Auto-Fit Active: Sequence ({rawSeqDuration.toFixed(1)}s){" "}
                {rawSeqDuration < voiceoverDuration
                  ? `will seamlessly loop & crossfade to match ${voiceoverDuration.toFixed(1)}s voiceover.`
                  : `will trim cleanly at exact ${voiceoverDuration.toFixed(1)}s voiceover end.`}
              </div>
            )}
          </div>

          {/* 2. Built-in Free AI Voiceover (edge-tts) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">
                  2. Free AI Voiceover (edge-tts)
                </h2>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                $0 Free
              </span>
            </div>

            <textarea
              rows={4}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder="Paste your narration script here (brand names like TipzzNTrickz, AutomateUnit, n8n are preserved 100% accurately)..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400"
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  US / UK Neural Voice
                </label>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-[11px] text-white outline-none"
                >
                  {EDGE_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Speed</span>
                  <span className="font-mono text-cyan-300">{speed.toFixed(2)}x</span>
                </label>
                <input
                  type="range"
                  min={0.9}
                  max={1.25}
                  step={0.05}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="mt-2.5 w-full accent-cyan-400"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={isGeneratingTts || !scriptText.trim()}
              onClick={handleGenerateTts}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-3 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingTts ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {isGeneratingTts
                  ? "Synthesizing Voiceover + Synced Captions..."
                  : "Generate Free Voiceover & Captions"}
              </span>
            </button>

            {voiceoverUrl && (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-emerald-300">
                  <span>✓ Voiceover Ready ({voiceoverDuration.toFixed(1)}s)</span>
                  <span>{cues.length} caption lines synced</span>
                </div>
                <audio
                  ref={voAudioRef}
                  src={voiceoverUrl}
                  controls
                  onTimeUpdate={() => {
                    if (voAudioRef.current) setPreviewTime(voAudioRef.current.currentTime);
                  }}
                  onEnded={() => {
                    setIsPreviewPlaying(false);
                    bgmAudioRef.current?.pause();
                  }}
                  className="h-8 w-full"
                />
              </div>
            )}
          </div>

          {/* 3. Background Music + Auto-Ducking */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Music className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-white">
                  3. Background Music + Ducking
                </h2>
              </div>
              <button
                type="button"
                onClick={() => musicInputRef.current?.click()}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                {musicAsset ? "Replace .mp3" : "Attach .mp3"}
              </button>
              <input
                ref={musicInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
                className="hidden"
                onChange={(e) => handleUploadMusic(e.target.files?.[0])}
              />
            </div>

            {musicAsset ? (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="truncate font-semibold text-white">
                    {musicAsset.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMusicAsset(null)}
                    className="text-rose-400 hover:underline text-[11px] cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <audio ref={bgmAudioRef} src={musicAsset.streamUrl} loop className="hidden" />
                <div className="flex items-center justify-between gap-3 text-[11px]">
                  <span className="flex items-center gap-1 text-slate-400">
                    <Volume2 className="h-3.5 w-3.5" />
                    Base Vol: {Math.round(musicVolume * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.02}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-32 accent-emerald-400"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ducking}
                    onChange={(e) => setDucking(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  <span>Auto-duck music volume under AI voiceover (sidechain)</span>
                </label>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Optional: attach a royalty-free `.mp3` track. Auto-ducking dips the beat cleanly whenever narration speaks.
              </p>
            )}
          </div>
        </div>

        {/* Center Column: 9:16 & 16:9 Live Preview + Render Controls */}
        <div className="lg:col-span-4 flex flex-col items-center gap-4">
          {/* Aspect Ratio Switcher */}
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
            <button
              type="button"
              onClick={() => setAspect("9:16")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition cursor-pointer ${
                aspect === "9:16"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>9:16 Vertical (Shorts)</span>
            </button>
            <button
              type="button"
              onClick={() => setAspect("16:9")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition cursor-pointer ${
                aspect === "16:9"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>16:9 Long-Form (YT)</span>
            </button>
          </div>

          {/* Live Stage */}
          <div
            ref={stageRef}
            className={`relative overflow-hidden rounded-2xl border-2 border-slate-800 bg-slate-950 shadow-2xl select-none transition-all ${
              aspect === "9:16"
                ? "aspect-[9/16] w-full max-w-[330px]"
                : "aspect-video w-full max-w-[440px]"
            }`}
          >
            {activeVisual ? (
              activeVisual.asset.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeVisual.asset.streamUrl}
                  alt={activeVisual.asset.name}
                  className="h-full w-full object-cover transition-transform duration-1000 scale-105"
                />
              ) : (
                <video
                  key={activeVisual.asset.id}
                  src={activeVisual.asset.streamUrl}
                  autoPlay={isPreviewPlaying}
                  muted
                  loop
                  playsInline
                  className="h-full w-full object-cover"
                />
              )
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
                <Film className="mb-2 h-8 w-8 text-slate-600" />
                <p className="text-xs font-semibold text-slate-300">
                  Sequence Preview ({aspect})
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Upload Flow clips or images on the left and generate a free AI voiceover.
                </p>
              </div>
            )}

            {hookText.trim() && previewTime <= 4.5 && (
              <div className="pointer-events-none absolute left-4 right-4 top-6 z-20 flex justify-center">
                <div className="rounded-lg bg-amber-400 px-3 py-1 text-center text-xs font-black uppercase text-slate-950 shadow-lg">
                  {hookText}
                </div>
              </div>
            )}

            {activeCue && (
              <div
                onPointerDown={handleCaptionPointerDown}
                onPointerMove={handleCaptionPointerMove}
                onPointerUp={handleCaptionPointerUp}
                style={{
                  left: `${styleConfig.xPercent}%`,
                  top: `${styleConfig.yPercent}%`,
                  transform: "translate(-50%, -50%)",
                  fontFamily: styleConfig.fontFamily,
                  fontSize: `${previewFontSize}px`,
                  backgroundColor: styleConfig.backgroundEnabled
                    ? `${styleConfig.backgroundColor}cc`
                    : "transparent",
                }}
                className="absolute z-30 w-[86%] cursor-grab rounded-xl px-2.5 py-1.5 text-center font-black leading-tight active:cursor-grabbing"
              >
                <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
                  {(activeCue.words?.length
                    ? activeCue.words
                    : activeCue.text.split(" ").map((w) => ({
                        word: w,
                        start: activeCue.start,
                        end: activeCue.end,
                        emphasis: false,
                      }))
                  ).map((w, idx) => {
                    const isActive = previewTime >= w.start && previewTime <= w.end;
                    const display = styleConfig.uppercase ? w.word.toUpperCase() : w.word;
                    return (
                      <span
                        key={`${activeCue.id}-${idx}`}
                        style={{
                          color:
                            isActive || w.emphasis
                              ? styleConfig.highlightColor
                              : styleConfig.primaryColor,
                          textShadow: styleConfig.backgroundEnabled
                            ? "none"
                            : `0 2px 0 ${styleConfig.outlineColor}, 2px 0 0 ${styleConfig.outlineColor}, -2px 0 0 ${styleConfig.outlineColor}, 0 -2px 0 ${styleConfig.outlineColor}`,
                        }}
                        className={isActive && styleConfig.popScale ? "animate-word-pop" : ""}
                      >
                        {display}
                      </span>
                    );
                  })}
                </div>
                {isDraggingCaption && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    <Move className="h-2.5 w-2.5" />
                    X:{styleConfig.xPercent}% Y:{styleConfig.yPercent}%
                  </span>
                )}
              </div>
            )}

            {watermarkText.trim() && (
              <div className="pointer-events-none absolute bottom-4 left-0 right-0 z-20 flex justify-center">
                <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold text-white/85">
                  {watermarkText}
                </span>
              </div>
            )}
          </div>

          {/* Preview Scrubber + Export Box */}
          <div className="w-full max-w-[380px] rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={sequence.length === 0 && !voiceoverUrl}
                onClick={togglePreviewPlay}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                {isPreviewPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{isPreviewPlaying ? "Pause" : "Preview Sync"}</span>
              </button>
              <span className="font-mono text-slate-300">
                {previewTime.toFixed(1)}s / {targetDuration.toFixed(1)}s
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={targetDuration}
              step={0.1}
              value={Math.min(targetDuration, previewTime)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="w-full accent-amber-400"
            />

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Export video title..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={hookText}
                onChange={(e) => setHookText(e.target.value)}
                placeholder="Top hook (optional)"
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="@Brand handle"
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none"
              />
            </div>

            <button
              type="button"
              disabled={sequence.length === 0 || isAssembling}
              onClick={handleAssembleExport}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              {isAssembling ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {isAssembling
                  ? `Assembling ${aspect} MP4...`
                  : billingEnabled
                  ? `Assemble & Export ${aspect} MP4 (1 Credit)`
                  : `Assemble & Export ${aspect} MP4 (Free)`}
              </span>
            </button>
          </div>
        </div>

        {/* Right Column: Existing Script-Synced Caption Editor & Presets */}
        <div className="lg:col-span-4">
          <CaptionEditorPanel
            cues={cues}
            onChangeCues={setCues}
            styleConfig={styleConfig}
            onChangeStyle={setStyleConfig}
            currentTime={previewTime}
            startTime={0}
            endTime={targetDuration}
            onSeek={handleSeek}
          />
        </div>
      </div>
    </div>
  );
}

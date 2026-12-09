"use client";

import React from "react";
import { Activity, Loader2, ScissorsLineDashed } from "lucide-react";
import type { AudioAnalysisResult } from "@/lib/types";

interface WaveformTimelineProps {
  duration: number;
  startTime: number;
  endTime: number;
  currentTime: number;
  waveform: AudioAnalysisResult | null;
  removeSilences: boolean;
  onToggleRemoveSilences: () => void;
  onAnalyzeAudio: () => void;
  isAnalyzingAudio: boolean;
  onSeek: (time: number) => void;
  disabled?: boolean;
}

export function WaveformTimeline({
  duration,
  startTime,
  endTime,
  currentTime,
  waveform,
  removeSilences,
  onToggleRemoveSilences,
  onAnalyzeAudio,
  isAnalyzingAudio,
  onSeek,
  disabled,
}: WaveformTimelineProps) {
  const safeDuration = Math.max(1, duration || waveform?.duration || 22);
  const peaks = waveform?.peaks?.length
    ? waveform.peaks
    : Array.from({ length: 80 }, () => 0.16);
  const silences = waveform?.silences || [];

  const silencesInClip = silences.filter(
    (s) => s.end > startTime && s.start < endTime
  );
  const totalSavedSec = silencesInClip.reduce(
    (acc, s) =>
      acc + Math.max(0, Math.min(endTime, s.end) - Math.max(startTime, s.start)),
    0
  );

  const playheadPct = Math.max(
    0,
    Math.min(100, (currentTime / safeDuration) * 100)
  );
  const startPct = Math.max(0, Math.min(100, (startTime / safeDuration) * 100));
  const endPct = Math.max(startPct, Math.min(100, (endTime / safeDuration) * 100));

  return (
    <div className="w-full max-w-[360px] rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-white">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          <span>Audio Waveform</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled || isAnalyzingAudio}
            onClick={onAnalyzeAudio}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            {isAnalyzingAudio && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{waveform ? "Re-Scan" : "Scan Audio"}</span>
          </button>

          <button
            type="button"
            disabled={!waveform || silencesInClip.length === 0}
            onClick={onToggleRemoveSilences}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition cursor-pointer disabled:opacity-40 ${
              removeSilences
                ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                : "border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
            }`}
            title="Automatically cut silent dead pauses (>0.6s) during preview & export"
          >
            <ScissorsLineDashed className="h-3 w-3" />
            <span>
              {removeSilences
                ? `Cutting ${silencesInClip.length} Pauses (-${totalSavedSec.toFixed(1)}s)`
                : `Cut Silences (${silencesInClip.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Interactive Waveform Strip */}
      <div
        onClick={(e) => {
          if (disabled) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          onSeek(Number((ratio * safeDuration).toFixed(2)));
        }}
        className="relative flex h-14 w-full cursor-pointer items-center gap-[1.5px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950 px-1.5"
        title="Click anywhere on the waveform to seek"
      >
        {/* Active clip window highlight */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 bg-amber-400/10 border-x border-amber-400/50"
          style={{
            left: `${startPct}%`,
            width: `${Math.max(1, endPct - startPct)}%`,
          }}
        />

        {/* Detected Silence Zones */}
        {silences.map((s, idx) => {
          const left = (s.start / safeDuration) * 100;
          const width = ((s.end - s.start) / safeDuration) * 100;
          return (
            <div
              key={`${s.start}-${idx}`}
              className={`pointer-events-none absolute top-0 bottom-0 ${
                removeSilences ? "bg-rose-500/35" : "bg-rose-500/15"
              }`}
              style={{ left: `${left}%`, width: `${Math.max(0.8, width)}%` }}
            />
          );
        })}

        {/* RMS Bars */}
        {peaks.map((amp, i) => {
          const barPct = (i / peaks.length) * 100;
          const insideClip = barPct >= startPct && barPct <= endPct;
          return (
            <div
              key={i}
              className={`z-10 flex-1 rounded-full transition-colors ${
                insideClip ? "bg-amber-400" : "bg-slate-600/70"
              }`}
              style={{ height: `${Math.max(10, Math.round(amp * 88))}%` }}
            />
          );
        })}

        {/* Playhead */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
          style={{ left: `${playheadPct}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>
          {waveform
            ? `${silences.length} dead-air silences detected (>0.6s)`
            : "Click Scan Audio to visualize waveform & cut silences"}
        </span>
        {removeSilences && totalSavedSec > 0 && (
          <span className="font-semibold text-rose-300">
            Fast-cut active (-{totalSavedSec.toFixed(1)}s)
          </span>
        )}
      </div>
    </div>
  );
}

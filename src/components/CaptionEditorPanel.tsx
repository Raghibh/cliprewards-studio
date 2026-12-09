"use client";

import React, { useState } from "react";
import {
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Type,
} from "lucide-react";
import { CAPTION_PRESETS } from "@/lib/presets";
import type { CaptionCue, CaptionStyleConfig, WordToken } from "@/lib/types";

interface CaptionEditorPanelProps {
  cues: CaptionCue[];
  onChangeCues: (next: CaptionCue[]) => void;
  styleConfig: CaptionStyleConfig;
  onChangeStyle: (updater: (prev: CaptionStyleConfig) => CaptionStyleConfig) => void;
  currentTime: number;
  startTime: number;
  endTime: number;
  onSeek: (time: number) => void;
}

function rebuildWordsFromText(text: string, start: number, end: number, prevWords: WordToken[]): WordToken[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const step = Math.max(0.08, (end - start) / tokens.length);
  const emphSet = new Set(prevWords.filter((w) => w.emphasis).map((w) => w.word.toLowerCase()));
  return tokens.map((word, idx) => {
    const wStart = Number((start + idx * step).toFixed(3));
    const wEnd = Number(Math.min(end, wStart + step).toFixed(3));
    return {
      word,
      start: wStart,
      end: Math.max(wStart + 0.06, wEnd),
      emphasis: emphSet.has(word.toLowerCase()),
    };
  });
}

export function CaptionEditorPanel({
  cues,
  onChangeCues,
  styleConfig,
  onChangeStyle,
  currentTime,
  startTime,
  endTime,
  onSeek,
}: CaptionEditorPanelProps) {
  const [tab, setTab] = useState<"lines" | "style">("lines");

  const visibleCues = cues.filter(
    (c) => c.end >= startTime - 0.5 && c.start <= endTime + 0.5
  );

  const handleEditCueText = (cueId: string, newText: string) => {
    onChangeCues(
      cues.map((c) =>
        c.id === cueId
          ? {
              ...c,
              text: newText,
              words: rebuildWordsFromText(newText, c.start, c.end, c.words || []),
            }
          : c
      )
    );
  };

  const handleToggleWordEmphasis = (cueId: string, wordIdx: number) => {
    onChangeCues(
      cues.map((c) => {
        if (c.id !== cueId) return c;
        const words = (c.words || []).map((w, idx) =>
          idx === wordIdx ? { ...w, emphasis: !w.emphasis } : w
        );
        return { ...c, words };
      })
    );
  };

  const handleSplitCue = (cueId: string) => {
    const target = cues.find((c) => c.id === cueId);
    if (!target || (target.words?.length || 0) < 2) return;
    const mid = Math.ceil(target.words.length / 2);
    const firstWords = target.words.slice(0, mid);
    const secondWords = target.words.slice(mid);
    const splitTime = firstWords[firstWords.length - 1].end;

    const firstCue: CaptionCue = {
      id: `${target.id}-a`,
      start: target.start,
      end: splitTime,
      text: firstWords.map((w) => w.word).join(" "),
      words: firstWords,
    };
    const secondCue: CaptionCue = {
      id: `${target.id}-b`,
      start: splitTime,
      end: target.end,
      text: secondWords.map((w) => w.word).join(" "),
      words: secondWords,
    };

    const next: CaptionCue[] = [];
    for (const c of cues) {
      if (c.id === cueId) {
        next.push(firstCue, secondCue);
      } else {
        next.push(c);
      }
    }
    onChangeCues(next);
  };

  const handleDeleteCue = (cueId: string) => {
    onChangeCues(cues.filter((c) => c.id !== cueId));
  };

  const handleAddCueAtPlayhead = () => {
    const s = Number(Math.max(startTime, currentTime).toFixed(2));
    const e = Number(Math.min(endTime, s + 2.4).toFixed(2));
    const text = "Your punchy caption line";
    const newCue: CaptionCue = {
      id: `cue-${Date.now()}`,
      start: s,
      end: Math.max(s + 0.8, e),
      text,
      words: rebuildWordsFromText(text, s, Math.max(s + 0.8, e), []),
    };
    const next = [...cues, newCue].sort((a, b) => a.start - b.start);
    onChangeCues(next);
  };

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
      {/* Header Tabs */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setTab("lines")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "lines"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            <span>Line-by-Line Captions ({visibleCues.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("style")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "style"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Presets & Styling</span>
          </button>
        </div>

        {tab === "lines" && (
          <button
            type="button"
            onClick={handleAddCueAtPlayhead}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-amber-400" />
            <span>Add Line</span>
          </button>
        )}
      </div>

      {/* Tab Body */}
      {tab === "lines" ? (
        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 max-h-[540px]">
          {visibleCues.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center">
              <Sparkles className="mx-auto mb-2 h-6 w-6 text-slate-500" />
              <p className="text-sm font-medium text-slate-300">
                No captions in this clip window yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;Auto-Transcribe&rdquo; after loading a video, or click &ldquo;Add Line&rdquo; to write custom captions.
              </p>
            </div>
          ) : (
            visibleCues.map((cue) => {
              const isActive = currentTime >= cue.start && currentTime <= cue.end;
              return (
                <div
                  key={cue.id}
                  className={`rounded-xl border p-3 transition ${
                    isActive
                      ? "border-amber-400/70 bg-amber-400/10 shadow-md shadow-amber-500/5"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSeek(cue.start)}
                      className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-300 hover:bg-slate-700 cursor-pointer"
                      title="Jump video playhead to this line"
                    >
                      {cue.start.toFixed(2)}s → {cue.end.toFixed(2)}s
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleSplitCue(cue.id)}
                        disabled={(cue.words?.length || 0) < 2}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 cursor-pointer"
                        title="Split line into two shorter lines"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCue(cue.id)}
                        className="rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                        title="Delete caption line"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={cue.text}
                    onChange={(e) => handleEditCueText(cue.id, e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm font-medium text-white outline-none focus:border-amber-400"
                  />

                  {cue.words && cue.words.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {cue.words.map((w, idx) => (
                        <button
                          key={`${cue.id}-w-${idx}`}
                          type="button"
                          onClick={() => handleToggleWordEmphasis(cue.id, idx)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                            w.emphasis
                              ? "bg-amber-400 text-slate-950"
                              : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                          }`}
                          title="Click to permanently highlight/pop this keyword"
                        >
                          {w.word}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto p-4 max-h-[540px]">
          {/* Viral Presets Grid */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              1-Click Viral Caption Presets
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {CAPTION_PRESETS.map((preset) => {
                const selected = styleConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeStyle((prev) => ({
                        ...preset.style,
                        xPercent: prev.xPercent,
                        yPercent: prev.yPercent,
                      }))
                    }
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-amber-400 bg-amber-400/10"
                        : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white">
                        {preset.name}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: preset.style.highlightColor,
                          color: "#09090b",
                        }}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font & Size */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Font Family
              </label>
              <select
                value={styleConfig.fontFamily}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, fontFamily: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                <option value="Arial Black">Arial Black (Bold)</option>
                <option value="Impact">Impact (Condensed)</option>
                <option value="Verdana">Verdana (Clean)</option>
                <option value="Trebuchet MS">Trebuchet MS</option>
                <option value="Georgia">Georgia (Editorial)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 flex justify-between text-xs font-medium text-slate-300">
                <span>Font Size</span>
                <span className="text-amber-300">{styleConfig.fontSize}px</span>
              </label>
              <input
                type="range"
                min={40}
                max={96}
                value={styleConfig.fontSize}
                onChange={(e) =>
                  onChangeStyle((prev) => ({
                    ...prev,
                    fontSize: Number(e.target.value),
                  }))
                }
                className="mt-2 w-full accent-amber-400"
              />
            </div>
          </div>

          {/* Colors */}
          <div className="grid grid-cols-3 gap-3">
            <label className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs">
              <span className="block text-slate-400 mb-1.5">Base Text</span>
              <input
                type="color"
                value={styleConfig.primaryColor}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, primaryColor: e.target.value }))
                }
                className="h-7 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs">
              <span className="block text-slate-400 mb-1.5">Active Word</span>
              <input
                type="color"
                value={styleConfig.highlightColor}
                onChange={(e) =>
                  onChangeStyle((prev) => ({
                    ...prev,
                    highlightColor: e.target.value,
                  }))
                }
                className="h-7 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs">
              <span className="block text-slate-400 mb-1.5">Outline / BG</span>
              <input
                type="color"
                value={
                  styleConfig.backgroundEnabled
                    ? styleConfig.backgroundColor
                    : styleConfig.outlineColor
                }
                onChange={(e) =>
                  onChangeStyle((prev) =>
                    prev.backgroundEnabled
                      ? { ...prev, backgroundColor: e.target.value }
                      : { ...prev, outlineColor: e.target.value }
                  )
                }
                className="h-7 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                onChangeStyle((prev) => ({ ...prev, uppercase: !prev.uppercase }))
              }
              className={`rounded-lg border px-2.5 py-2 font-semibold transition cursor-pointer ${
                styleConfig.uppercase
                  ? "border-amber-400 bg-amber-400/15 text-amber-300"
                  : "border-slate-800 bg-slate-950 text-slate-400"
              }`}
            >
              UPPERCASE
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeStyle((prev) => ({ ...prev, popScale: !prev.popScale }))
              }
              className={`rounded-lg border px-2.5 py-2 font-semibold transition cursor-pointer ${
                styleConfig.popScale
                  ? "border-amber-400 bg-amber-400/15 text-amber-300"
                  : "border-slate-800 bg-slate-950 text-slate-400"
              }`}
            >
              Word Pop
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeStyle((prev) => ({
                  ...prev,
                  backgroundEnabled: !prev.backgroundEnabled,
                }))
              }
              className={`rounded-lg border px-2.5 py-2 font-semibold transition cursor-pointer ${
                styleConfig.backgroundEnabled
                  ? "border-amber-400 bg-amber-400/15 text-amber-300"
                  : "border-slate-800 bg-slate-950 text-slate-400"
              }`}
            >
              BG Pill
            </button>
          </div>

          {/* Position Reset */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
            <span className="text-slate-400">
              Drag caption in 9:16 preview • Position:{" "}
              <strong className="text-white">
                {styleConfig.xPercent}%, {styleConfig.yPercent}%
              </strong>
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeStyle((prev) => ({ ...prev, xPercent: 50, yPercent: 72 }))
              }
              className="inline-flex items-center gap-1 text-amber-300 hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

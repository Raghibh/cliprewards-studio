"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  Maximize2,
  Move,
  Pause,
  Play,
  Repeat,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CaptionCue, CaptionStyleConfig, VideoSource } from "@/lib/types";

interface VerticalPreviewPlayerProps {
  source: VideoSource | null;
  cues: CaptionCue[];
  styleConfig: CaptionStyleConfig;
  onChangeStyle: (updater: (prev: CaptionStyleConfig) => CaptionStyleConfig) => void;
  startTime: number;
  endTime: number;
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  seekRequest: { time: number; seq: number } | null;
  hookText: string;
  watermarkText: string;
  cropMode: "blur" | "crop";
  onChangeCropMode: (mode: "blur" | "crop") => void;
}

export function VerticalPreviewPlayer({
  source,
  cues,
  styleConfig,
  onChangeStyle,
  startTime,
  endTime,
  currentTime,
  onTimeUpdate,
  seekRequest,
  hookText,
  watermarkText,
  cropMode,
  onChangeCropMode,
}: VerticalPreviewPlayerProps) {
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);

  // Sync explicit seek requests (e.g. clicking a line in the transcript editor)
  useEffect(() => {
    if (!seekRequest || !mainVideoRef.current) return;
    mainVideoRef.current.currentTime = seekRequest.time;
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = seekRequest.time;
    }
    onTimeUpdate(seekRequest.time);
  }, [seekRequest, onTimeUpdate]);

  // Reset playhead when source changes
  useEffect(() => {
    setIsPlaying(false);
  }, [source?.id]);

  const togglePlay = async () => {
    const vid = mainVideoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < startTime || vid.currentTime >= endTime) {
        vid.currentTime = startTime;
        if (bgVideoRef.current) bgVideoRef.current.currentTime = startTime;
      }
      await vid.play();
      if (bgVideoRef.current && cropMode === "blur") {
        bgVideoRef.current.currentTime = vid.currentTime;
        bgVideoRef.current.play().catch(() => {});
      }
      setIsPlaying(true);
    } else {
      vid.pause();
      bgVideoRef.current?.pause();
      setIsPlaying(false);
    }
  };

  const handleVideoTimeUpdate = () => {
    const vid = mainVideoRef.current;
    if (!vid) return;
    const t = vid.currentTime;
    onTimeUpdate(t);

    if (loopClip && isPlaying && t >= endTime) {
      vid.currentTime = startTime;
      if (bgVideoRef.current) bgVideoRef.current.currentTime = startTime;
    }
  };

  const activeCue = useMemo(() => {
    return cues.find((c) => currentTime >= c.start && currentTime <= c.end) || null;
  }, [cues, currentTime]);

  const showHook =
    hookText.trim().length > 0 &&
    currentTime >= startTime &&
    currentTime <= startTime + 4.5;

  // Drag-and-drop caption positioning inside 9:16 frame
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingCaption(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCaption || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.round(Math.max(15, Math.min(85, rawX)));
    const clampedY = Math.round(Math.max(14, Math.min(88, rawY)));

    // Subtle snap near horizontal center
    const snappedX = Math.abs(clampedX - 50) <= 3 ? 50 : clampedX;

    onChangeStyle((prev) => ({
      ...prev,
      xPercent: snappedX,
      yPercent: clampedY,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCaption) return;
    setIsDraggingCaption(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const clipDuration = Math.max(0.5, endTime - startTime);
  const progressPct = Math.max(
    0,
    Math.min(100, ((currentTime - startTime) / clipDuration) * 100)
  );

  // Scale font size proportionally from 1080x1920 canvas to preview container
  const previewFontSize = Math.max(13, Math.round(styleConfig.fontSize * 0.27));

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Top toolbar */}
      <div className="flex w-full max-w-[340px] items-center justify-between gap-2 text-xs">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => onChangeCropMode("blur")}
            className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              cropMode === "blur"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            9:16 Blur Fit
          </button>
          <button
            type="button"
            onClick={() => onChangeCropMode("crop")}
            className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              cropMode === "crop"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            9:16 Full Crop
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowSafeZones((s) => !s)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition cursor-pointer ${
            showSafeZones
              ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-300"
              : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
          }`}
          title="Toggle TikTok / Reels UI safe-zone guides"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Safe Zone</span>
        </button>
      </div>

      {/* 9:16 Vertical Stage */}
      <div
        ref={frameRef}
        className="relative aspect-[9/16] w-full max-w-[330px] overflow-hidden rounded-2xl border-2 border-slate-800 bg-slate-950 shadow-2xl shadow-black/70 select-none"
      >
        {source ? (
          <>
            {cropMode === "blur" && (
              <video
                ref={bgVideoRef}
                src={source.streamUrl}
                muted
                playsInline
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-xl brightness-50"
              />
            )}
            <video
              ref={mainVideoRef}
              src={source.streamUrl}
              muted={isMuted}
              playsInline
              onTimeUpdate={handleVideoTimeUpdate}
              onEnded={() => setIsPlaying(false)}
              onClick={togglePlay}
              className={`relative z-10 h-full w-full cursor-pointer ${
                cropMode === "crop" ? "object-cover" : "object-contain"
              }`}
            />
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <Maximize2 className="mb-3 h-8 w-8 text-slate-600" />
            <p className="text-sm font-semibold text-slate-300">
              No Video Loaded Yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Paste a YouTube link, drop a desktop video, or launch the 22s Sample Demo.
            </p>
          </div>
        )}

        {/* Top Viral Hook Banner */}
        {showHook && (
          <div className="pointer-events-none absolute left-4 right-4 top-8 z-20 flex justify-center">
            <div className="rounded-lg bg-amber-400 px-3 py-1 text-center text-xs font-black uppercase tracking-wide text-slate-950 shadow-lg">
              {hookText}
            </div>
          </div>
        )}

        {/* Interactive Drag-and-Drop Line-by-Line Captions */}
        {activeCue && (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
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
            className={`absolute z-30 w-[86%] cursor-grab rounded-xl px-2.5 py-1.5 text-center font-black leading-tight transition-shadow active:cursor-grabbing ${
              isDraggingCaption ? "ring-2 ring-amber-400 bg-slate-950/60" : "hover:ring-1 hover:ring-white/30"
            }`}
            title="Drag anywhere inside the 9:16 frame to reposition captions"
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
                const isActiveWord =
                  currentTime >= w.start && currentTime <= w.end;
                const displayWord = styleConfig.uppercase
                  ? w.word.toUpperCase()
                  : w.word;
                const isHighlighted = isActiveWord || Boolean(w.emphasis);

                return (
                  <span
                    key={`${activeCue.id}-${idx}`}
                    style={{
                      color: isHighlighted
                        ? styleConfig.highlightColor
                        : styleConfig.primaryColor,
                      textShadow: styleConfig.backgroundEnabled
                        ? "none"
                        : `0 2px 0 ${styleConfig.outlineColor}, 2px 0 0 ${styleConfig.outlineColor}, -2px 0 0 ${styleConfig.outlineColor}, 0 -2px 0 ${styleConfig.outlineColor}, 0 4px 10px rgba(0,0,0,0.85)`,
                    }}
                    className={`inline-block transition-transform duration-75 ${
                      isActiveWord && styleConfig.popScale
                        ? "animate-word-pop"
                        : ""
                    }`}
                  >
                    {displayWord}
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

        {/* Campaign Watermark / Handle */}
        {watermarkText.trim() && (
          <div className="pointer-events-none absolute bottom-5 left-0 right-0 z-20 flex justify-center">
            <span className="rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/80 backdrop-blur-sm">
              {watermarkText}
            </span>
          </div>
        )}

        {/* TikTok / Reels UI Safe Zone Guide */}
        {showSafeZones && (
          <div className="pointer-events-none absolute inset-0 z-40">
            <div className="absolute right-2 bottom-20 flex flex-col items-center gap-3 rounded-xl border border-dashed border-cyan-400/70 bg-cyan-500/10 px-2 py-3 text-[9px] font-semibold text-cyan-200">
              <span>Like</span>
              <span>Comment</span>
              <span>Share</span>
            </div>
            <div className="absolute bottom-2 left-2 right-14 rounded-lg border border-dashed border-cyan-400/70 bg-cyan-500/10 p-2 text-[9px] font-semibold text-cyan-200">
              Platform Caption & Audio Area (Keep captions above)
            </div>
          </div>
        )}
      </div>

      {/* Player Controls */}
      <div className="w-full max-w-[330px] rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <div
          className="mb-2.5 h-2 w-full cursor-pointer overflow-hidden rounded-full bg-slate-800"
          onClick={(e) => {
            if (!source || !mainVideoRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const target = startTime + ratio * clipDuration;
            mainVideoRef.current.currentTime = target;
            if (bgVideoRef.current) bgVideoRef.current.currentTime = target;
            onTimeUpdate(target);
          }}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!source}
              onClick={togglePlay}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400 text-slate-950 transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
              title={isPlaying ? "Pause" : "Play Clip"}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setLoopClip((l) => !l)}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium cursor-pointer ${
                loopClip
                  ? "border-amber-400/50 bg-amber-400/10 text-amber-300"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
              title="Loop trimmed clip range"
            >
              <Repeat className="h-3 w-3" />
              <span>Loop</span>
            </button>
          </div>

          <span className="font-mono text-[11px] text-slate-300">
            {currentTime.toFixed(1)}s / {endTime.toFixed(1)}s
          </span>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  Focus,
  Loader2,
  Maximize2,
  Move,
  Pause,
  Play,
  Repeat,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  CaptionCue,
  CaptionStyleConfig,
  CropMode,
  SilenceSegment,
  VideoSource,
} from "@/lib/types";

interface VerticalPreviewPlayerProps {
  source: VideoSource | null;
  brollSource: VideoSource | null;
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
  cropMode: CropMode;
  onChangeCropMode: (mode: CropMode) => void;
  focusXPercent: number;
  onChangeFocusX: (val: number) => void;
  onAutoFaceTrack: () => Promise<void>;
  isFaceTracking: boolean;
  removeSilences: boolean;
  silences: SilenceSegment[];
}

export function VerticalPreviewPlayer({
  source,
  brollSource,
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
  focusXPercent,
  onChangeFocusX,
  onAutoFaceTrack,
  isFaceTracking,
  removeSilences,
  silences,
}: VerticalPreviewPlayerProps) {
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const brollVideoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);

  useEffect(() => {
    if (!seekRequest || !mainVideoRef.current) return;
    mainVideoRef.current.currentTime = seekRequest.time;
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = seekRequest.time;
    }
    onTimeUpdate(seekRequest.time);
  }, [seekRequest, onTimeUpdate]);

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
      if (brollVideoRef.current && cropMode === "split") {
        brollVideoRef.current.play().catch(() => {});
      }
      setIsPlaying(true);
    } else {
      vid.pause();
      bgVideoRef.current?.pause();
      brollVideoRef.current?.pause();
      setIsPlaying(false);
    }
  };

  const handleVideoTimeUpdate = () => {
    const vid = mainVideoRef.current;
    if (!vid) return;
    let t = vid.currentTime;

    // Live silence skip during preview when enabled
    if (removeSilences && isPlaying && silences.length > 0) {
      const hit = silences.find((s) => t >= s.start + 0.05 && t < s.end - 0.05);
      if (hit) {
        const jumpTo = Math.min(endTime, hit.end);
        vid.currentTime = jumpTo;
        if (bgVideoRef.current) bgVideoRef.current.currentTime = jumpTo;
        t = jumpTo;
      }
    }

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
  const previewFontSize = Math.max(13, Math.round(styleConfig.fontSize * 0.27));

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Framing Mode Bar */}
      <div className="flex w-full max-w-[360px] flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          {(
            [
              { id: "blur", label: "Blur Fit" },
              { id: "crop", label: "Face Crop" },
              { id: "split", label: "Split-Screen" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeCropMode(m.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                cropMode === m.id
                  ? "bg-amber-400 text-slate-950 font-bold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowSafeZones((s) => !s)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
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

      {/* Face-Track & Focus X Bar */}
      {(cropMode === "crop" || cropMode === "split") && (
        <div className="flex w-full max-w-[360px] items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px]">
          <button
            type="button"
            disabled={!source || isFaceTracking}
            onClick={onAutoFaceTrack}
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-500/30 px-2 py-1 font-semibold text-cyan-300 hover:bg-cyan-500/30 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {isFaceTracking ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Focus className="h-3 w-3" />
            )}
            <span>Auto Face-Track</span>
          </button>
          <input
            type="range"
            min={15}
            max={85}
            value={focusXPercent}
            onChange={(e) => onChangeFocusX(Number(e.target.value))}
            className="flex-1 accent-cyan-400"
            title="Horizontal speaker crop focus"
          />
          <span className="font-mono text-slate-300 w-9 text-right">
            {focusXPercent}%
          </span>
        </div>
      )}

      {/* 9:16 Vertical Stage */}
      <div
        ref={frameRef}
        className="relative aspect-[9/16] w-full max-w-[330px] overflow-hidden rounded-2xl border-2 border-slate-800 bg-slate-950 shadow-2xl shadow-black/70 select-none"
      >
        {source ? (
          cropMode === "split" ? (
            <div className="flex h-full w-full flex-col">
              {/* Top 50%: Primary Speaker */}
              <div className="relative h-1/2 w-full overflow-hidden border-b border-slate-800/80">
                <video
                  ref={mainVideoRef}
                  src={source.streamUrl}
                  muted={isMuted}
                  playsInline
                  onTimeUpdate={handleVideoTimeUpdate}
                  onEnded={() => setIsPlaying(false)}
                  onClick={togglePlay}
                  style={{ objectPosition: `${focusXPercent}% center` }}
                  className="h-full w-full cursor-pointer object-cover"
                />
              </div>
              {/* Bottom 50%: B-Roll / Procedural Ambient */}
              <div className="relative h-1/2 w-full overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-950">
                {brollSource ? (
                  <video
                    ref={brollVideoRef}
                    src={brollSource.streamUrl}
                    muted
                    loop
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                    <div className="h-16 w-16 rounded-full bg-gradient-to-tr from-cyan-400/30 to-emerald-400/30 blur-xl animate-pulse" />
                    <p className="mt-2 text-[11px] font-semibold text-cyan-200/80">
                      Split-Screen Ambient Loop
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Upload custom B-roll on the left or export with generated ambient motion
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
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
                style={
                  cropMode === "crop"
                    ? { objectPosition: `${focusXPercent}% center` }
                    : undefined
                }
                className={`relative z-10 h-full w-full cursor-pointer ${
                  cropMode === "crop" ? "object-cover" : "object-contain"
                }`}
              />
            </>
          )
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
              top: `${cropMode === "split" && styleConfig.yPercent === 72 ? 50 : styleConfig.yPercent}%`,
              transform: "translate(-50%, -50%)",
              fontFamily: styleConfig.fontFamily,
              fontSize: `${previewFontSize}px`,
              backgroundColor: styleConfig.backgroundEnabled
                ? `${styleConfig.backgroundColor}cc`
                : "transparent",
            }}
            className={`absolute z-30 w-[86%] cursor-grab rounded-xl px-2.5 py-1.5 text-center font-black leading-tight transition-shadow active:cursor-grabbing ${
              isDraggingCaption
                ? "ring-2 ring-amber-400 bg-slate-950/60"
                : "hover:ring-1 hover:ring-white/30"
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
      <div className="w-full max-w-[360px] rounded-xl border border-slate-800 bg-slate-900/80 p-3">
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

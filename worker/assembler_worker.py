"""
ClipRewards Studio — AI Video Assembler Worker.

Provides:
1. `tts`: Free high-quality neural voiceover via edge-tts with exact
   WordBoundary/SentenceBoundary timestamps so brand names in the script
   are preserved 100% accurately in line-by-line captions.
2. `assemble`: Multi-clip + Ken-Burns image sequence stitcher with auto-fit
   to voiceover length, cross-fade transitions, background music auto-ducking
   (sidechaincompress), script-synced ASS captions, and 9:16 / 16:9 export.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from ass_generator import chunk_words_into_lines, generate_ass_content
from media_worker import POWER_WORDS, escape_ffmpeg_filter_path, probe_video, run_cmd


def probe_audio_duration(audio_path: str) -> float:
    """Measure exact audio duration in seconds via ffprobe."""
    proc = run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            audio_path,
        ]
    )
    data = json.loads(proc.stdout or "{}")
    fmt = data.get("format") or {}
    return round(float(fmt.get("duration", 0.0)), 3)


def speed_to_edge_rate(speed: float) -> str:
    """Convert multiplier (e.g. 1.0, 1.15, 0.9) into edge-tts rate string ('+15%')."""
    pct = round((float(speed) - 1.0) * 100)
    if pct >= 0:
        return f"+{pct}%"
    return f"{pct}%"


def _align_tokens_from_script(
    script_text: str,
    word_events: list[dict[str, Any]],
    total_duration: float,
) -> list[dict[str, Any]]:
    """
    Reconcile edge-tts boundary events with original script whitespace tokens
    so exact capitalization/spelling of brand names (TipzzNTrickz, AutomateUnit, n8n)
    is always preserved.
    """
    script_tokens = [t for t in script_text.strip().split() if t]
    if not script_tokens:
        return []

    if not word_events:
        step = max(0.12, total_duration / len(script_tokens))
        words: list[dict[str, Any]] = []
        for idx, tok in enumerate(script_tokens):
            s = round(idx * step, 3)
            e = round(min(total_duration, (idx + 1) * step), 3)
            words.append(
                {
                    "word": tok,
                    "start": s,
                    "end": max(s + 0.08, e),
                    "emphasis": tok.lower().strip(".,!?") in POWER_WORDS,
                }
            )
        return words

    # If event count matches script tokens closely, map 1-to-1 or proportionally
    if len(word_events) == len(script_tokens):
        mapped: list[dict[str, Any]] = []
        for tok, ev in zip(script_tokens, word_events):
            s = float(ev["start"])
            e = max(s + 0.08, float(ev["end"]))
            mapped.append(
                {
                    "word": tok,
                    "start": round(s, 3),
                    "end": round(e, 3),
                    "emphasis": tok.lower().strip(".,!?") in POWER_WORDS,
                }
            )
        return mapped

    # Otherwise use word_events directly (each already carries exact spoken token from script)
    # and gently restore exact casing for matching normalized words
    script_by_norm = {t.lower().strip(".,!?;:\"'()"): t for t in script_tokens}
    out: list[dict[str, Any]] = []
    for ev in word_events:
        raw = str(ev.get("word", "")).strip()
        if not raw:
            continue
        norm = raw.lower().strip(".,!?;:\"'()")
        display = script_by_norm.get(norm, raw)
        s = float(ev["start"])
        e = max(s + 0.08, float(ev["end"]))
        out.append(
            {
                "word": display,
                "start": round(s, 3),
                "end": round(e, 3),
                "emphasis": norm in POWER_WORDS,
            }
        )
    return out


async def _synthesize_edge_tts(
    text: str,
    voice: str,
    rate: str,
    output_mp3: str,
) -> list[dict[str, Any]]:
    import edge_tts

    Path(output_mp3).parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(text, voice=voice, rate=rate, boundary="WordBoundary")

    word_events: list[dict[str, Any]] = []
    sentence_events: list[dict[str, Any]] = []

    with open(output_mp3, "wb") as f:
        async for chunk in communicate.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                data = chunk.get("data")
                if data:
                    f.write(data)
            elif ctype == "WordBoundary":
                start_s = float(chunk.get("offset", 0)) / 10_000_000.0
                dur_s = float(chunk.get("duration", 2_000_000)) / 10_000_000.0
                tok = str(chunk.get("text", "")).strip()
                if tok:
                    word_events.append(
                        {
                            "word": tok,
                            "start": start_s,
                            "end": max(start_s + 0.08, start_s + dur_s),
                        }
                    )
            elif ctype == "SentenceBoundary":
                start_s = float(chunk.get("offset", 0)) / 10_000_000.0
                dur_s = float(chunk.get("duration", 5_000_000)) / 10_000_000.0
                sent = str(chunk.get("text", "")).strip()
                if sent:
                    sentence_events.append({"text": sent, "start": start_s, "end": start_s + dur_s})

    if not word_events and sentence_events:
        for seg in sentence_events:
            toks = seg["text"].split()
            if not toks:
                continue
            step = max(0.08, (seg["end"] - seg["start"]) / len(toks))
            for idx, t in enumerate(toks):
                s = seg["start"] + idx * step
                word_events.append({"word": t, "start": s, "end": s + step})

    return word_events


def cmd_tts(args: argparse.Namespace) -> dict[str, Any]:
    script_text = Path(args.text_file).read_text(encoding="utf-8-sig").strip()
    if not script_text:
        raise ValueError("Script text cannot be empty.")

    rate_str = speed_to_edge_rate(args.speed)
    word_events = asyncio.run(
        _synthesize_edge_tts(script_text, args.voice, rate_str, args.output)
    )
    duration = probe_audio_duration(args.output)
    aligned_words = _align_tokens_from_script(script_text, word_events, duration)
    cues = chunk_words_into_lines(aligned_words, max_words_per_line=4, max_chars_per_line=26)

    return {
        "ok": True,
        "outputPath": args.output,
        "duration": duration,
        "voice": args.voice,
        "speed": args.speed,
        "wordCount": len(aligned_words),
        "cues": cues,
    }


def _normalize_segment(
    item: dict[str, Any],
    dest_mp4: str,
    width: int,
    height: int,
    fps: int = 30,
) -> float:
    """
    Convert any video clip or image (with smooth Ken Burns zoompan) into a uniform
    video-only MP4 at WxH, 30fps, yuv420p. Returns segment duration in seconds.
    """
    src_path = str(item["path"])
    kind = str(item.get("kind", "video"))

    if kind == "image":
        img_dur = max(2.0, float(item.get("duration", 4.5)))
        frames = max(30, round(img_dur * fps))
        vf = (
            f"scale={width * 2}:{height * 2}:force_original_aspect_ratio=increase,"
            f"crop={width * 2}:{height * 2},"
            f"zoompan=z='min(zoom+0.0012,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d={frames}:s={width}x{height}:fps={fps},"
            f"setsar=1,format=yuv420p"
        )
        run_cmd(
            [
                "ffmpeg",
                "-y",
                "-loop",
                "1",
                "-i",
                src_path,
                "-vf",
                vf,
                "-t",
                f"{img_dur:.3f}",
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                dest_mp4,
            ]
        )
        return img_dur

    info = probe_video(src_path)
    vid_dur = max(0.6, float(info.get("duration") or item.get("duration") or 4.0))
    trim_dur = float(item.get("trimDuration", 0))
    effective_dur = min(vid_dur, trim_dur) if trim_dur > 0.5 else vid_dur

    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},fps={fps},setsar=1,format=yuv420p"
    )
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-t",
            f"{effective_dur:.3f}",
            "-i",
            src_path,
            "-vf",
            vf,
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            dest_mp4,
        ]
    )
    return probe_video(dest_mp4)["duration"] or effective_dur


def plan_sequence_durations(
    segment_durations: list[float],
    target_duration: float,
    crossfade_sec: float,
) -> list[int]:
    """
    Determine how many times/indices of normalized segments are needed so total
    cross-faded sequence reaches at least target_duration.
    """
    if not segment_durations:
        return []
    indices: list[int] = []
    acc = 0.0
    idx = 0
    while True:
        seg_idx = idx % len(segment_durations)
        seg_dur = segment_durations[seg_idx]
        if not indices:
            acc += seg_dur
        else:
            effective_xf = min(crossfade_sec, max(0.0, seg_dur * 0.35))
            acc += max(0.3, seg_dur - effective_xf)
        indices.append(seg_idx)
        idx += 1
        if acc >= target_duration or idx >= 60:
            break
    return indices


def cmd_assemble(args: argparse.Namespace) -> dict[str, Any]:
    payload = json.loads(Path(args.payload).read_text(encoding="utf-8-sig"))
    clips = payload.get("clips") or []
    if not clips:
        raise ValueError("Please add at least one video clip or image to assemble.")

    output_path = str(payload["outputPath"])
    aspect = str(payload.get("aspect", "9:16"))
    width, height = (1920, 1080) if aspect == "16:9" else (1080, 1920)
    crossfade_sec = max(0.0, min(1.5, float(payload.get("crossfadeSec", 0.35))))
    voiceover_path = str(payload.get("voiceoverPath") or "")
    music_path = str(payload.get("musicPath") or "")
    music_volume = max(0.02, min(0.8, float(payload.get("musicVolume", 0.22))))
    ducking = bool(payload.get("ducking", True))
    cues = payload.get("cues") or []
    style_config = payload.get("style") or {}
    hook_text = str(payload.get("hookText", ""))
    watermark_text = str(payload.get("watermarkText", ""))

    has_vo = bool(voiceover_path and Path(voiceover_path).exists())
    has_music = bool(music_path and Path(music_path).exists())

    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    ass_path = str(Path(output_path).with_suffix(".ass"))

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        norm_files: list[str] = []
        norm_durs: list[float] = []

        for i, item in enumerate(clips):
            seg_out = str(tmp / f"norm_{i}.mp4")
            dur = _normalize_segment(item, seg_out, width, height)
            norm_files.append(seg_out)
            norm_durs.append(dur)

        if has_vo:
            target_duration = max(1.0, probe_audio_duration(voiceover_path))
        else:
            raw_sum = sum(norm_durs) - max(0, len(norm_durs) - 1) * crossfade_sec
            target_duration = max(1.0, raw_sum)

        chosen_order = plan_sequence_durations(norm_durs, target_duration, crossfade_sec)
        stitched_video = str(tmp / "stitched_video.mp4")

        if len(chosen_order) == 1:
            run_cmd(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    norm_files[chosen_order[0]],
                    "-t",
                    f"{target_duration:.3f}",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    stitched_video,
                ]
            )
        elif crossfade_sec <= 0.01:
            concat_txt = tmp / "concat.txt"
            concat_txt.write_text(
                "\n".join(f"file '{Path(norm_files[i]).as_posix()}'" for i in chosen_order),
                encoding="utf-8",
            )
            run_cmd(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(concat_txt),
                    "-t",
                    f"{target_duration:.3f}",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    stitched_video,
                ]
            )
        else:
            # Chain xfade transitions cleanly
            cmd: list[str] = ["ffmpeg", "-y"]
            for seq_i in chosen_order:
                cmd.extend(["-i", norm_files[seq_i]])

            filter_lines: list[str] = []
            prev_label = "[0:v]"
            timeline_offset = norm_durs[chosen_order[0]]

            for step in range(1, len(chosen_order)):
                seg_dur = norm_durs[chosen_order[step]]
                xf = round(min(crossfade_sec, seg_dur * 0.35, timeline_offset * 0.35), 3)
                offset = max(0.05, round(timeline_offset - xf, 3))
                out_label = "[vout]" if step == len(chosen_order) - 1 else f"[vx{step}]"
                filter_lines.append(
                    f"{prev_label}[{step}:v]xfade=transition=fade:duration={xf:.3f}:offset={offset:.3f}{out_label}"
                )
                prev_label = out_label
                timeline_offset = offset + seg_dur

            cmd.extend(
                [
                    "-filter_complex",
                    ";".join(filter_lines),
                    "-map",
                    "[vout]",
                    "-t",
                    f"{target_duration:.3f}",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-pix_fmt",
                    "yuv420p",
                    stitched_video,
                ]
            )
            run_cmd(cmd)

        # Generate script-synced ASS captions at target canvas dimensions
        ass_content = generate_ass_content(
            cues=cues,
            clip_start=0.0,
            clip_end=target_duration,
            style_config=style_config,
            hook_text=hook_text,
            watermark_text=watermark_text,
            canvas_width=width,
            canvas_height=height,
        )
        Path(ass_path).write_text(ass_content, encoding="utf-8")
        escaped_ass = escape_ffmpeg_filter_path(ass_path)

        # Final pass: burn captions + mix voiceover + auto-ducked background music
        final_cmd: list[str] = ["ffmpeg", "-y", "-i", stitched_video]

        if has_vo and has_music:
            final_cmd.extend(["-i", voiceover_path, "-stream_loop", "-1", "-i", music_path])
            if ducking:
                audio_fc = (
                    f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=2[vo_mix][vo_sc];"
                    f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume={music_volume:.2f}[bgm];"
                    f"[bgm][vo_sc]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=350[ducked];"
                    f"[vo_mix][ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]"
                )
            else:
                audio_fc = (
                    f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo[vo_mix];"
                    f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume={music_volume:.2f}[bgm];"
                    f"[vo_mix][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]"
                )
            final_cmd.extend(
                [
                    "-filter_complex",
                    f"[0:v]ass='{escaped_ass}'[vout];{audio_fc}",
                    "-map",
                    "[vout]",
                    "-map",
                    "[aout]",
                ]
            )
        elif has_vo:
            final_cmd.extend(
                [
                    "-i",
                    voiceover_path,
                    "-vf",
                    f"ass='{escaped_ass}'",
                    "-map",
                    "0:v",
                    "-map",
                    "1:a",
                ]
            )
        elif has_music:
            final_cmd.extend(
                [
                    "-stream_loop",
                    "-1",
                    "-i",
                    music_path,
                    "-filter_complex",
                    f"[0:v]ass='{escaped_ass}'[vout];[1:a]volume={music_volume:.2f}[aout]",
                    "-map",
                    "[vout]",
                    "-map",
                    "[aout]",
                ]
            )
        else:
            final_cmd.extend(["-vf", f"ass='{escaped_ass}'", "-map", "0:v"])

        final_cmd.extend(
            [
                "-t",
                f"{target_duration:.3f}",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
                output_path,
            ]
        )
        run_cmd(final_cmd)

    info = probe_video(output_path)
    size_bytes = Path(output_path).stat().st_size
    return {
        "ok": True,
        "outputPath": output_path,
        "assPath": ass_path,
        "duration": info["duration"],
        "width": info["width"],
        "height": info["height"],
        "sizeBytes": size_bytes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="ClipRewards Studio — AI Video Assembler Worker")
    sub = parser.add_subparsers(dest="command", required=True)

    p_tts = sub.add_parser("tts")
    p_tts.add_argument("--text-file", required=True)
    p_tts.add_argument("--voice", default="en-US-AndrewMultilingualNeural")
    p_tts.add_argument("--speed", type=float, default=1.05)
    p_tts.add_argument("--output", required=True)

    p_asm = sub.add_parser("assemble")
    p_asm.add_argument("--payload", required=True)

    args = parser.parse_args()
    try:
        if args.command == "tts":
            res = cmd_tts(args)
        elif args.command == "assemble":
            res = cmd_assemble(args)
        else:
            raise ValueError(f"Unknown command: {args.command}")
        print(json.dumps(res))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

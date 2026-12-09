"""
ClipRewards Studio Python Media Worker.

Handles YouTube downloads (yt-dlp), video probing (ffprobe), dual-mode speech-to-text
transcription (local openai-whisper or OpenAI Whisper API), viral hook detection,
and 9:16 vertical FFmpeg rendering with burned-in line-by-line ASS captions.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from ass_generator import chunk_words_into_lines, generate_ass_content


POWER_WORDS = {
    "secret",
    "mistake",
    "never",
    "always",
    "stop",
    "million",
    "money",
    "truth",
    "why",
    "how",
    "crazy",
    "insane",
    "hack",
    "viral",
    "wrong",
    "fastest",
    "free",
    "warning",
    "actually",
    "nobody",
    "everyone",
}


def run_cmd(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    """Run subprocess and raise RuntimeError with stderr on failure."""
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({' '.join(cmd[:3])}): {proc.stderr.strip()}")
    return proc


def probe_video(video_path: str) -> dict[str, Any]:
    """Inspect video duration and resolution with ffprobe."""
    proc = run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            video_path,
        ]
    )
    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams") or [{}]
    fmt = data.get("format") or {}
    return {
        "width": int(streams[0].get("width", 1920)),
        "height": int(streams[0].get("height", 1080)),
        "duration": round(float(fmt.get("duration", 0.0)), 2),
    }


def cmd_probe(args: argparse.Namespace) -> dict[str, Any]:
    info = probe_video(args.input)
    return {"ok": True, **info}


def cmd_download(args: argparse.Namespace) -> dict[str, Any]:
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    output_template = str(out_dir / f"{args.video_id}.%(ext)s")

    ydl_cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--no-playlist",
        "-f",
        "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best",
        "--merge-output-format",
        "mp4",
        "--print-json",
        "-o",
        output_template,
        args.url,
    ]
    proc = run_cmd(ydl_cmd)

    meta: dict[str, Any] = {}
    for line in reversed((proc.stdout or "").splitlines()):
        line = line.strip()
        if line.startswith("{"):
            try:
                meta = json.loads(line)
                break
            except json.JSONDecodeError:
                continue

    expected_mp4 = out_dir / f"{args.video_id}.mp4"
    if not expected_mp4.exists():
        matches = list(out_dir.glob(f"{args.video_id}.*"))
        if not matches:
            raise RuntimeError("yt-dlp completed but no output video file was found.")
        expected_mp4 = matches[0]

    info = probe_video(str(expected_mp4))
    return {
        "ok": True,
        "filePath": str(expected_mp4),
        "title": meta.get("title") or "YouTube Video",
        "channel": meta.get("uploader") or meta.get("channel") or "Creator",
        "thumbnail": meta.get("thumbnail") or "",
        "duration": info["duration"] or float(meta.get("duration") or 0),
        "width": info["width"],
        "height": info["height"],
    }


def extract_audio(video_path: str, audio_path: str) -> None:
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            video_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-b:a",
            "48k",
            audio_path,
        ]
    )


def transcribe_with_openai(audio_path: str) -> list[dict[str, Any]]:
    from openai import OpenAI

    client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
    with open(audio_path, "rb") as audio_file:
        resp = client.audio.transcriptions.create(
            model="whisper-1",
            file=audio_file,
            response_format="verbose_json",
            timestamp_granularities=["word", "segment"],
        )

    words_raw = getattr(resp, "words", None) or []
    words: list[dict[str, Any]] = []
    for w in words_raw:
        token = str(getattr(w, "word", "") if not isinstance(w, dict) else w.get("word", "")).strip()
        start = float(getattr(w, "start", 0.0) if not isinstance(w, dict) else w.get("start", 0.0))
        end = float(getattr(w, "end", start + 0.25) if not isinstance(w, dict) else w.get("end", start + 0.25))
        if token:
            words.append(
                {
                    "word": token,
                    "start": start,
                    "end": end,
                    "emphasis": token.lower().strip(".,!?") in POWER_WORDS,
                }
            )
    if words:
        return chunk_words_into_lines(words)

    segments_raw = getattr(resp, "segments", None) or []
    return _segments_to_word_cues(segments_raw)


def _segments_to_word_cues(segments: list[Any]) -> list[dict[str, Any]]:
    """Fallback synthesizer when only segment timestamps are available."""
    words: list[dict[str, Any]] = []
    for seg in segments:
        text = str(seg.get("text", "") if isinstance(seg, dict) else getattr(seg, "text", "")).strip()
        start = float(seg.get("start", 0.0) if isinstance(seg, dict) else getattr(seg, "start", 0.0))
        end = float(seg.get("end", start + 1.0) if isinstance(seg, dict) else getattr(seg, "end", start + 1.0))
        tokens = text.split()
        if not tokens:
            continue
        step = max(0.08, (end - start) / len(tokens))
        for idx, tok in enumerate(tokens):
            w_start = round(start + idx * step, 3)
            w_end = round(min(end, w_start + step), 3)
            words.append(
                {
                    "word": tok,
                    "start": w_start,
                    "end": max(w_start + 0.06, w_end),
                    "emphasis": tok.lower().strip(".,!?") in POWER_WORDS,
                }
            )
    return chunk_words_into_lines(words)


def transcribe_with_local_whisper(audio_path: str, model_name: str = "base") -> list[dict[str, Any]]:
    import whisper

    model = whisper.load_model(model_name)
    result = model.transcribe(audio_path, word_timestamps=True, fp16=False)
    words: list[dict[str, Any]] = []
    for seg in result.get("segments") or []:
        seg_words = seg.get("words") or []
        if seg_words:
            for w in seg_words:
                token = str(w.get("word", "")).strip()
                if not token:
                    continue
                start = float(w.get("start", seg.get("start", 0.0)))
                end = float(w.get("end", start + 0.2))
                words.append(
                    {
                        "word": token,
                        "start": start,
                        "end": max(start + 0.06, end),
                        "emphasis": token.lower().strip(".,!?") in POWER_WORDS,
                    }
                )
        else:
            words_from_seg = _segments_to_word_cues([seg])
            for cue in words_from_seg:
                words.extend(cue["words"])
    return chunk_words_into_lines(words)


def detect_viral_hooks(cues: list[dict[str, Any]], total_duration: float) -> list[dict[str, Any]]:
    """
    Identify top short-form clip windows (15s-55s) from caption cues.
    Uses OpenAI GPT-4o-mini when OPENAI_API_KEY is available, or fast local heuristics.
    """
    if not cues:
        end_t = min(30.0, max(5.0, total_duration or 30.0))
        return [
            {
                "id": "hook-1",
                "title": "Opening Highlight",
                "hookText": "WATCH THIS PART",
                "start": 0.0,
                "end": round(end_t, 2),
                "score": 82,
                "reason": "Strong opening segment ready for 9:16 vertical export.",
            }
        ]

    if os.environ.get("OPENAI_API_KEY"):
        try:
            from openai import OpenAI

            compact_lines = [
                f"[{c['start']:.1f}s - {c['end']:.1f}s] {c['text']}" for c in cues[:180]
            ]
            prompt = (
                "You are a viral Content Rewards short-form editor. Given timestamped lines from a video, "
                "pick up to 4 high-retention 15-55 second clip windows. Return ONLY valid JSON with key 'clips', "
                "each item having: title (short), hookText (punchy 3-6 words uppercase), start (number), end (number), "
                "score (integer 60-99), reason (1 concise sentence).\n\nTranscript:\n"
                + "\n".join(compact_lines)
            )
            client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
            completion = client.chat.completions.create(
                model="gpt-4o-mini",
                response_format={"type": "json_object"},
                messages=[{"role": "user", "content": prompt}],
                temperature=0.4,
            )
            parsed = json.loads(completion.choices[0].message.content or "{}")
            clips = parsed.get("clips") or []
            if clips:
                normalized = []
                for idx, clip in enumerate(clips[:4]):
                    s = max(0.0, float(clip.get("start", 0.0)))
                    e = min(total_duration or s + 35.0, max(s + 6.0, float(clip.get("end", s + 25.0))))
                    normalized.append(
                        {
                            "id": f"hook-{idx + 1}",
                            "title": str(clip.get("title", f"Viral Moment #{idx + 1}")),
                            "hookText": str(clip.get("hookText", "WAIT UNTIL THE END")).upper(),
                            "start": round(s, 2),
                            "end": round(e, 2),
                            "score": int(clip.get("score", 85)),
                            "reason": str(clip.get("reason", "High-energy speaking cadence and clear hook.")),
                        }
                    )
                return normalized
        except Exception:
            pass

    # Local heuristic viral hook scoring
    candidates: list[dict[str, Any]] = []
    window_target = min(32.0, max(12.0, total_duration * 0.45)) if total_duration > 0 else 28.0
    step_cues = max(1, len(cues) // 6)

    for i in range(0, len(cues), step_cues):
        w_start = float(cues[i]["start"])
        w_end = w_start
        window_texts: list[str] = []
        j = i
        while j < len(cues) and (float(cues[j]["end"]) - w_start) <= max(18.0, window_target):
            w_end = float(cues[j]["end"])
            window_texts.append(str(cues[j]["text"]))
            j += 1

        if w_end - w_start < 4.0 and total_duration > 6.0:
            w_end = min(total_duration, w_start + min(25.0, total_duration - w_start))

        joined = " ".join(window_texts)
        tokens = re.findall(r"[a-zA-Z0-9']+", joined.lower())
        power_hits = sum(1 for t in tokens if t in POWER_WORDS)
        question_hits = joined.count("?") * 3
        exclaim_hits = joined.count("!") * 2
        number_hits = len(re.findall(r"\b\d+\b", joined)) * 2
        density = min(20, len(tokens) // 4)
        score = min(97, max(68, 66 + power_hits * 4 + question_hits + exclaim_hits + number_hits + density))

        first_line = str(cues[i]["text"]).strip()
        hook_words = first_line.split()[:5]
        hook_title = " ".join(hook_words).strip(".,!?") or f"Clip Segment {len(candidates) + 1}"

        candidates.append(
            {
                "id": f"hook-{len(candidates) + 1}",
                "title": hook_title,
                "hookText": (hook_title[:34]).upper(),
                "start": round(w_start, 2),
                "end": round(w_end, 2),
                "score": score,
                "reason": (
                    f"Contains {power_hits} high-retention trigger words & {len(tokens)} spoken words "
                    f"({w_end - w_start:.1f}s)."
                ),
            }
        )

    candidates.sort(key=lambda c: c["score"], reverse=True)
    # Deduplicate overlapping windows
    selected: list[dict[str, Any]] = []
    for cand in candidates:
        if all(abs(cand["start"] - prev["start"]) >= 8.0 for prev in selected):
            selected.append(cand)
        if len(selected) >= 4:
            break
    return selected


def cmd_transcribe(args: argparse.Namespace) -> dict[str, Any]:
    info = probe_video(args.input)
    mode = args.mode
    has_openai = bool(os.environ.get("OPENAI_API_KEY"))

    if mode == "auto":
        effective_mode = "openai" if has_openai else "local"
    elif mode == "openai" and not has_openai:
        raise RuntimeError("OPENAI_API_KEY is not configured. Switch transcription mode to Local Whisper.")
    else:
        effective_mode = mode

    with tempfile.TemporaryDirectory() as tmp_dir:
        audio_path = str(Path(tmp_dir) / "audio.mp3")
        extract_audio(args.input, audio_path)
        if effective_mode == "openai":
            cues = transcribe_with_openai(audio_path)
        else:
            cues = transcribe_with_local_whisper(audio_path, model_name=args.whisper_model)

    hooks = detect_viral_hooks(cues, info["duration"])
    return {
        "ok": True,
        "engine": effective_mode,
        "duration": info["duration"],
        "width": info["width"],
        "height": info["height"],
        "cues": cues,
        "hooks": hooks,
    }


def escape_ffmpeg_filter_path(path_str: str) -> str:
    """Escape Windows/POSIX path for FFmpeg ass=... filter argument."""
    normalized = path_str.replace("\\", "/")
    normalized = normalized.replace(":", "\\:")
    normalized = normalized.replace("'", "\\'")
    return normalized


def cmd_render(args: argparse.Namespace) -> dict[str, Any]:
    payload = json.loads(Path(args.payload).read_text(encoding="utf-8-sig"))
    input_path = str(payload["inputPath"])
    output_path = str(payload["outputPath"])
    clip_start = float(payload.get("startTime", 0.0))
    clip_end = float(payload.get("endTime", clip_start + 15.0))
    cues = payload.get("cues") or []
    style_config = payload.get("style") or {}
    hook_text = str(payload.get("hookText", ""))
    watermark_text = str(payload.get("watermarkText", ""))
    crop_mode = str(payload.get("cropMode", "blur"))

    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    ass_path = str(Path(output_path).with_suffix(".ass"))
    ass_content = generate_ass_content(
        cues=cues,
        clip_start=clip_start,
        clip_end=clip_end,
        style_config=style_config,
        hook_text=hook_text,
        watermark_text=watermark_text,
    )
    Path(ass_path).write_text(ass_content, encoding="utf-8")

    escaped_ass = escape_ffmpeg_filter_path(ass_path)
    duration = max(0.5, clip_end - clip_start)

    if crop_mode == "crop":
        vf_filter = (
            f"scale=1080:1920:force_original_aspect_ratio=increase,"
            f"crop=1080:1920,setsar=1,ass='{escaped_ass}'"
        )
    else:
        vf_filter = (
            f"split[bg][fg];"
            f"[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=22:6[bg2];"
            f"[fg]scale=1080:-2:force_original_aspect_ratio=decrease[fg2];"
            f"[bg2][fg2]overlay=(W-w)/2:(H-h)/2,setsar=1,ass='{escaped_ass}'"
        )

    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-ss",
            f"{clip_start:.3f}",
            "-t",
            f"{duration:.3f}",
            "-i",
            input_path,
            "-vf",
            vf_filter,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "21",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            output_path,
        ]
    )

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
    parser = argparse.ArgumentParser(description="ClipRewards Studio Media Worker")
    sub = parser.add_subparsers(dest="command", required=True)

    p_probe = sub.add_parser("probe")
    p_probe.add_argument("--input", required=True)

    p_dl = sub.add_parser("download")
    p_dl.add_argument("--url", required=True)
    p_dl.add_argument("--output-dir", required=True)
    p_dl.add_argument("--video-id", required=True)

    p_tr = sub.add_parser("transcribe")
    p_tr.add_argument("--input", required=True)
    p_tr.add_argument("--mode", default="auto", choices=["auto", "local", "openai"])
    p_tr.add_argument("--whisper-model", default="base")

    p_ren = sub.add_parser("render")
    p_ren.add_argument("--payload", required=True)

    args = parser.parse_args()
    try:
        if args.command == "probe":
            res = cmd_probe(args)
        elif args.command == "download":
            res = cmd_download(args)
        elif args.command == "transcribe":
            res = cmd_transcribe(args)
        elif args.command == "render":
            res = cmd_render(args)
        else:
            raise ValueError(f"Unknown command: {args.command}")
        print(json.dumps(res))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

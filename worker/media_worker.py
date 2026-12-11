"""
ClipRewards Studio Python Media Worker.

Handles YouTube downloads (yt-dlp), video probing (ffprobe), dual-mode speech-to-text
transcription (local openai-whisper or OpenAI Whisper API), viral hook detection,
audio waveform + silence detection, OpenCV auto face-tracking, and 9:16 vertical
FFmpeg rendering (blur-fit, face-centered crop, split-screen + silence removal)
with burned-in line-by-line ASS captions.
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

import numpy as np

from ass_generator import (
    chunk_words_into_lines,
    compute_keep_segments,
    generate_ass_content,
    remap_cues_to_keep_segments,
)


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
        "--max-filesize",
        "2G",
        "--match-filter",
        "!is_live",
        "-f",
        "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best",
        "--merge-output-format",
        "mp4",
        "--print-json",
        "-o",
        output_template,
        "--",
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


def analyze_waveform_and_silences(
    video_path: str,
    bins: int = 120,
    min_silence_sec: float = 0.6,
    silence_ratio: float = 0.08,
) -> dict[str, Any]:
    """
    Extract mono 8kHz PCM via FFmpeg, compute normalized waveform peak bars,
    and detect dead-air silence segments longer than min_silence_sec.
    """
    info = probe_video(video_path)
    duration = float(info.get("duration") or 0.0)

    proc = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            video_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "8000",
            "-f",
            "f32le",
            "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if proc.returncode != 0 or not proc.stdout:
        return {"peaks": [0.2] * bins, "silences": [], "duration": duration}

    samples = np.frombuffer(proc.stdout, dtype=np.float32)
    if samples.size == 0:
        return {"peaks": [0.2] * bins, "silences": [], "duration": duration}

    if duration <= 0:
        duration = round(samples.size / 8000.0, 2)

    # Waveform bars
    chunk_size = max(1, samples.size // bins)
    peaks: list[float] = []
    for i in range(bins):
        s_idx = i * chunk_size
        e_idx = samples.size if i == bins - 1 else min(samples.size, (i + 1) * chunk_size)
        seg = samples[s_idx:e_idx]
        if seg.size == 0:
            peaks.append(0.05)
        else:
            rms = float(np.sqrt(np.mean(np.square(seg))))
            peaks.append(rms)

    max_peak = max(peaks) if peaks else 1.0
    if max_peak > 1e-6:
        peaks = [round(min(1.0, max(0.04, p / max_peak)), 3) for p in peaks]
    else:
        peaks = [0.05] * bins

    # Silence detection using 50ms windows (400 samples @ 8kHz)
    win_samples = 400
    win_sec = win_samples / 8000.0
    num_wins = samples.size // win_samples
    if num_wins == 0:
        return {"peaks": peaks, "silences": [], "duration": duration}

    reshaped = samples[: num_wins * win_samples].reshape(num_wins, win_samples)
    win_rms = np.sqrt(np.mean(np.square(reshaped), axis=1))
    ref_level = float(np.percentile(win_rms, 90)) if win_rms.size else 0.1
    threshold = max(0.004, ref_level * silence_ratio)

    silences: list[dict[str, float]] = []
    in_silence = False
    sil_start = 0.0
    for idx, val in enumerate(win_rms):
        t = idx * win_sec
        if val < threshold:
            if not in_silence:
                in_silence = True
                sil_start = t
        else:
            if in_silence:
                in_silence = False
                dur = t - sil_start
                if dur >= min_silence_sec:
                    silences.append(
                        {
                            "start": round(sil_start, 2),
                            "end": round(t, 2),
                            "duration": round(dur, 2),
                        }
                    )

    if in_silence:
        end_t = num_wins * win_sec
        dur = end_t - sil_start
        if dur >= min_silence_sec:
            silences.append(
                {
                    "start": round(sil_start, 2),
                    "end": round(end_t, 2),
                    "duration": round(dur, 2),
                }
            )

    return {"peaks": peaks, "silences": silences, "duration": duration}


def cmd_waveform(args: argparse.Namespace) -> dict[str, Any]:
    res = analyze_waveform_and_silences(
        args.input,
        bins=args.bins,
        min_silence_sec=args.min_silence,
    )
    return {"ok": True, **res}


def detect_face_focus_x(video_path: str, start_time: float, end_time: float) -> dict[str, Any]:
    """
    Detect dominant horizontal speaker position (focusXPercent 15-85) across clip.
    Uses OpenCV Haar cascade if installed; falls back cleanly to centered framing.
    """
    try:
        import cv2  # type: ignore
    except ImportError:
        return {
            "focusXPercent": 50,
            "engine": "center_fallback",
            "facesDetected": 0,
            "note": "Install opencv-python-headless for automatic Haar face tracking.",
        }

    cascade_path = str(Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml")
    detector = cv2.CascadeClassifier(cascade_path)
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return {"focusXPercent": 50, "engine": "center_fallback", "facesDetected": 0}

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1280.0
    duration = max(1.0, end_time - start_time)
    sample_times = np.linspace(start_time, max(start_time + 0.5, end_time - 0.2), num=10)

    centers_x: list[float] = []
    for t in sample_times:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(t * fps))
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = detector.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=4, minSize=(48, 48))
        if len(faces) > 0:
            # Pick largest face
            x, _y, w, _h = max(faces, key=lambda b: b[2] * b[3])
            center_pct = ((x + w / 2.0) / width) * 100.0
            centers_x.append(center_pct)

    cap.release()
    if not centers_x:
        return {"focusXPercent": 50, "engine": "opencv_no_face", "facesDetected": 0}

    median_x = int(round(max(15.0, min(85.0, float(np.median(centers_x))))))
    return {
        "focusXPercent": median_x,
        "engine": "opencv_haar",
        "facesDetected": len(centers_x),
    }


def cmd_face_track(args: argparse.Namespace) -> dict[str, Any]:
    res = detect_face_focus_x(args.input, args.start, args.end)
    return {"ok": True, **res}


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
    waveform_data = analyze_waveform_and_silences(args.input)
    return {
        "ok": True,
        "engine": effective_mode,
        "duration": info["duration"],
        "width": info["width"],
        "height": info["height"],
        "cues": cues,
        "hooks": hooks,
        "waveform": waveform_data,
    }


def escape_ffmpeg_filter_path(path_str: str) -> str:
    """Escape Windows/POSIX path for FFmpeg ass=... filter argument."""
    normalized = path_str.replace("\\", "/")
    normalized = normalized.replace(":", "\\:")
    normalized = normalized.replace("'", "\\'")
    return normalized


def _compact_video_removing_silences(
    input_path: str,
    keep_segments: list[tuple[float, float]],
    compacted_path: str,
) -> None:
    """Concatenate non-silent [start, end] speech intervals into compacted_path."""
    filter_parts: list[str] = []
    concat_inputs: list[str] = []
    for idx, (s, e) in enumerate(keep_segments):
        filter_parts.append(
            f"[0:v]trim=start={s:.3f}:end={e:.3f},setpts=PTS-STARTPTS[v{idx}];"
        )
        filter_parts.append(
            f"[0:a]atrim=start={s:.3f}:end={e:.3f},asetpts=PTS-STARTPTS[a{idx}];"
        )
        concat_inputs.append(f"[v{idx}][a{idx}]")

    n = len(keep_segments)
    filter_complex = "".join(filter_parts) + "".join(concat_inputs) + f"concat=n={n}:v=1:a=1[outv][outa]"
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            input_path,
            "-filter_complex",
            filter_complex,
            "-map",
            "[outv]",
            "-map",
            "[outa]",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-c:a",
            "aac",
            compacted_path,
        ]
    )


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
    focus_x_pct = float(payload.get("focusXPercent", 50.0))
    broll_path = str(payload.get("brollPath") or "")
    remove_silences = bool(payload.get("removeSilences", False))
    silences = payload.get("silences") or []

    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    ass_path = str(Path(output_path).with_suffix(".ass"))

    with tempfile.TemporaryDirectory() as tmp_dir:
        effective_input = input_path
        effective_start = clip_start
        effective_end = clip_end
        effective_cues = cues

        if remove_silences and silences:
            keep_segments = compute_keep_segments(clip_start, clip_end, silences)
            if len(keep_segments) > 1 or (
                keep_segments and (keep_segments[0][0] > clip_start + 0.1 or keep_segments[0][1] < clip_end - 0.1)
            ):
                compacted_path = str(Path(tmp_dir) / "compacted.mp4")
                _compact_video_removing_silences(input_path, keep_segments, compacted_path)
                effective_input = compacted_path
                total_compacted = sum(e - s for s, e in keep_segments)
                effective_start = 0.0
                effective_end = max(0.5, total_compacted)
                effective_cues = remap_cues_to_keep_segments(cues, keep_segments)

        ass_content = generate_ass_content(
            cues=effective_cues,
            clip_start=effective_start,
            clip_end=effective_end,
            style_config=style_config,
            hook_text=hook_text,
            watermark_text=watermark_text,
        )
        Path(ass_path).write_text(ass_content, encoding="utf-8")

        escaped_ass = escape_ffmpeg_filter_path(ass_path)
        duration = max(0.5, effective_end - effective_start)
        focus_ratio = max(0.0, min(1.0, focus_x_pct / 100.0))

        ffmpeg_cmd: list[str] = [
            "ffmpeg",
            "-y",
            "-ss",
            f"{effective_start:.3f}",
            "-t",
            f"{duration:.3f}",
            "-i",
            effective_input,
        ]

        if crop_mode == "split":
            has_broll = bool(broll_path and Path(broll_path).exists())
            if has_broll:
                ffmpeg_cmd.extend(["-stream_loop", "-1", "-t", f"{duration:.3f}", "-i", broll_path])
            else:
                ffmpeg_cmd.extend(
                    [
                        "-f",
                        "lavfi",
                        "-i",
                        f"gradients=s=1080x960:r=30:d={duration:.3f}:c0=0x0f172a:c1=0x312e81:c2=0x064e3b:speed=0.35",
                    ]
                )

            filter_complex = (
                f"[0:v]scale=1080:960:force_original_aspect_ratio=increase,"
                f"crop=1080:960:(iw-1080)*{focus_ratio:.3f}:0,setsar=1[top];"
                f"[1:v]scale=1080:960:force_original_aspect_ratio=increase,"
                f"crop=1080:960,setsar=1[bot];"
                f"[top][bot]vstack=inputs=2,ass='{escaped_ass}'[vout]"
            )
            ffmpeg_cmd.extend(
                [
                    "-filter_complex",
                    filter_complex,
                    "-map",
                    "[vout]",
                    "-map",
                    "0:a?",
                ]
            )
        elif crop_mode == "crop":
            vf_filter = (
                f"scale=1080:1920:force_original_aspect_ratio=increase,"
                f"crop=1080:1920:(iw-1080)*{focus_ratio:.3f}:0,setsar=1,ass='{escaped_ass}'"
            )
            ffmpeg_cmd.extend(["-vf", vf_filter])
        else:
            vf_filter = (
                f"split[bg][fg];"
                f"[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=22:6[bg2];"
                f"[fg]scale=1080:-2:force_original_aspect_ratio=decrease[fg2];"
                f"[bg2][fg2]overlay=(W-w)/2:(H-h)/2,setsar=1,ass='{escaped_ass}'"
            )
            ffmpeg_cmd.extend(["-vf", vf_filter])

        ffmpeg_cmd.extend(
            [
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
                "-shortest",
                "-movflags",
                "+faststart",
                output_path,
            ]
        )

        run_cmd(ffmpeg_cmd)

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

    p_wf = sub.add_parser("waveform")
    p_wf.add_argument("--input", required=True)
    p_wf.add_argument("--bins", type=int, default=120)
    p_wf.add_argument("--min-silence", type=float, default=0.6)

    p_ft = sub.add_parser("face-track")
    p_ft.add_argument("--input", required=True)
    p_ft.add_argument("--start", type=float, default=0.0)
    p_ft.add_argument("--end", type=float, default=20.0)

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
        elif args.command == "waveform":
            res = cmd_waveform(args)
        elif args.command == "face-track":
            res = cmd_face_track(args)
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

"""
ASS (Advanced SubStation Alpha) subtitle generator for ClipRewards Studio.

Produces word-by-word animated line-by-line captions, optional top hook banners,
optional campaign handle watermarks, and silence-removal timestamp remapping
onto a 1080x1920 vertical canvas.
"""

from __future__ import annotations

from typing import Any


CANVAS_WIDTH = 1080
CANVAS_HEIGHT = 1920


def hex_to_ass_color(hex_color: str, alpha_hex: str = "00") -> str:
    """Convert #RRGGBB hex color into ASS &HAABBGGRR format."""
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    if len(cleaned) != 6:
        cleaned = "FFFFFF"
    r = cleaned[0:2].upper()
    g = cleaned[2:4].upper()
    b = cleaned[4:6].upper()
    return f"&H{alpha_hex.upper()}{b}{g}{r}"


def format_ass_time(seconds: float) -> str:
    """Format seconds (>= 0) as ASS timestamp H:MM:SS.cc."""
    clamped = max(0.0, float(seconds))
    total_cs = round(clamped * 100)
    cs = total_cs % 100
    total_sec = total_cs // 100
    sec = total_sec % 60
    total_min = total_sec // 60
    minutes = total_min % 60
    hours = total_min // 60
    return f"{hours}:{minutes:02d}:{sec:02d}.{cs:02d}"


def escape_ass_text(text: str) -> str:
    """Escape characters that have special meaning in ASS dialogue lines."""
    return (
        text.replace("\\", "\\\\")
        .replace("{", "\\{")
        .replace("}", "\\}")
        .replace("\n", "\\N")
    )


def compute_keep_segments(
    clip_start: float,
    clip_end: float,
    silences: list[dict[str, Any]],
) -> list[tuple[float, float]]:
    """Return non-silent [start, end] intervals within [clip_start, clip_end]."""
    if clip_end <= clip_start:
        return []

    blocked: list[tuple[float, float]] = []
    for s in silences:
        s_start = max(clip_start, float(s.get("start", 0.0)))
        s_end = min(clip_end, float(s.get("end", 0.0)))
        if s_end - s_start >= 0.25:
            blocked.append((s_start, s_end))

    blocked.sort()
    merged: list[tuple[float, float]] = []
    for b_start, b_end in blocked:
        if merged and b_start <= merged[-1][1] + 0.05:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b_end))
        else:
            merged.append((b_start, b_end))

    keep: list[tuple[float, float]] = []
    cursor = clip_start
    for b_start, b_end in merged:
        if b_start - cursor >= 0.25:
            keep.append((round(cursor, 3), round(b_start, 3)))
        cursor = max(cursor, b_end)

    if clip_end - cursor >= 0.25:
        keep.append((round(cursor, 3), round(clip_end, 3)))

    return keep or [(round(clip_start, 3), round(clip_end, 3))]


def map_time_through_segments(t: float, keep_segments: list[tuple[float, float]]) -> float:
    """Map an absolute source timestamp into compacted timeline seconds."""
    offset = 0.0
    for seg_start, seg_end in keep_segments:
        if t <= seg_start:
            return offset
        if t <= seg_end:
            return offset + (t - seg_start)
        offset += seg_end - seg_start
    return offset


def remap_cues_to_keep_segments(
    cues: list[dict[str, Any]],
    keep_segments: list[tuple[float, float]],
) -> list[dict[str, Any]]:
    """
    Shift cue and word timestamps so they match the compacted timeline
    produced after silence removal. Returns cues whose start/end are relative to 0.
    """
    remapped: list[dict[str, Any]] = []
    for cue in cues:
        c_start = float(cue.get("start", 0.0))
        c_end = float(cue.get("end", 0.0))
        new_start = map_time_through_segments(c_start, keep_segments)
        new_end = map_time_through_segments(c_end, keep_segments)
        if new_end - new_start < 0.05:
            continue

        new_words = []
        for w in cue.get("words") or []:
            ws = map_time_through_segments(float(w.get("start", c_start)), keep_segments)
            we = map_time_through_segments(float(w.get("end", c_end)), keep_segments)
            if we <= ws:
                we = ws + 0.05
            new_words.append(
                {
                    "word": w.get("word", ""),
                    "start": round(ws, 3),
                    "end": round(we, 3),
                    "emphasis": bool(w.get("emphasis", False)),
                }
            )

        remapped.append(
            {
                **cue,
                "start": round(new_start, 3),
                "end": round(new_end, 3),
                "words": new_words,
            }
        )
    return remapped


def chunk_words_into_lines(
    words: list[dict[str, Any]],
    max_words_per_line: int = 4,
    max_chars_per_line: int = 24,
    max_pause_sec: float = 0.65,
) -> list[dict[str, Any]]:
    """Group word-level timestamps into punchy line-by-line caption cues."""
    if not words:
        return []

    lines: list[dict[str, Any]] = []
    current_words: list[dict[str, Any]] = []
    current_chars = 0

    for idx, raw_word in enumerate(words):
        token = str(raw_word.get("word", "")).strip()
        if not token:
            continue
        start = float(raw_word.get("start", 0.0))
        end = max(start + 0.08, float(raw_word.get("end", start + 0.25)))
        word_obj = {
            "word": token,
            "start": round(start, 3),
            "end": round(end, 3),
            "emphasis": bool(raw_word.get("emphasis", False)),
        }

        prev_end = current_words[-1]["end"] if current_words else start
        gap = start - prev_end
        projected_chars = current_chars + len(token) + (1 if current_words else 0)

        should_break = bool(current_words) and (
            len(current_words) >= max_words_per_line
            or projected_chars > max_chars_per_line
            or gap > max_pause_sec
        )

        if should_break:
            lines.append(
                {
                    "id": f"line-{len(lines) + 1}",
                    "start": current_words[0]["start"],
                    "end": current_words[-1]["end"],
                    "text": " ".join(w["word"] for w in current_words),
                    "words": current_words,
                }
            )
            current_words = []
            current_chars = 0

        current_words.append(word_obj)
        current_chars += len(token) + (1 if len(current_words) > 1 else 0)

        if token[-1] in {".", "!", "?"} and idx < len(words) - 1:
            lines.append(
                {
                    "id": f"line-{len(lines) + 1}",
                    "start": current_words[0]["start"],
                    "end": current_words[-1]["end"],
                    "text": " ".join(w["word"] for w in current_words),
                    "words": current_words,
                }
            )
            current_words = []
            current_chars = 0

    if current_words:
        lines.append(
            {
                "id": f"line-{len(lines) + 1}",
                "start": current_words[0]["start"],
                "end": current_words[-1]["end"],
                "text": " ".join(w["word"] for w in current_words),
                "words": current_words,
            }
        )

    return lines


def generate_ass_content(
    cues: list[dict[str, Any]],
    clip_start: float,
    clip_end: float,
    style_config: dict[str, Any],
    hook_text: str = "",
    watermark_text: str = "",
    canvas_width: int = CANVAS_WIDTH,
    canvas_height: int = CANVAS_HEIGHT,
) -> str:
    """
    Build a complete ASS subtitle document relative to [clip_start, clip_end]
    at the target canvas resolution (1080x1920 for 9:16 or 1920x1080 for 16:9).
    """
    font_family = str(style_config.get("fontFamily", "Arial Black"))
    font_size = int(style_config.get("fontSize", 68))
    primary_hex = str(style_config.get("primaryColor", "#FFFFFF"))
    highlight_hex = str(style_config.get("highlightColor", "#FACC15"))
    outline_hex = str(style_config.get("outlineColor", "#000000"))
    bg_enabled = bool(style_config.get("backgroundEnabled", False))
    bg_hex = str(style_config.get("backgroundColor", "#0F172A"))
    uppercase = bool(style_config.get("uppercase", True))
    pop_scale = bool(style_config.get("popScale", True))
    x_pct = float(style_config.get("xPercent", 50))
    y_pct = float(style_config.get("yPercent", 72))

    margin_x = max(100, round(canvas_width * 0.08))
    margin_y = max(90, round(canvas_height * 0.08))
    pos_x = max(margin_x, min(canvas_width - margin_x, round((x_pct / 100.0) * canvas_width)))
    pos_y = max(margin_y, min(canvas_height - margin_y, round((y_pct / 100.0) * canvas_height)))

    primary_ass = hex_to_ass_color(primary_hex, "00")
    highlight_ass = hex_to_ass_color(highlight_hex, "00")
    outline_ass = hex_to_ass_color(outline_hex, "00")
    back_ass = hex_to_ass_color(bg_hex, "40" if bg_enabled else "80")
    border_style = 3 if bg_enabled else 1
    outline_width = 0 if bg_enabled else 6
    shadow_depth = 0 if bg_enabled else 3

    header = f"""[Script Info]
Title: ClipRewards Studio Captions
ScriptType: v4.00+
PlayResX: {canvas_width}
PlayResY: {canvas_height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,{font_family},{font_size},{primary_ass},{highlight_ass},{outline_ass},{back_ass},-1,0,0,0,100,100,0,0,{border_style},{outline_width},{shadow_depth},5,60,60,40,1
Style: Hook,{font_family},46,&H00111827,&H00111827,&H00FFFFFF,&H00FACC15,-1,0,0,0,100,100,0,0,3,14,0,5,60,60,40,1
Style: Watermark,Arial,30,&H55FFFFFF,&H55FFFFFF,&HAA000000,&H00000000,-1,0,0,0,100,100,1,0,1,2,0,5,40,40,30,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: list[str] = []
    clip_duration = max(0.5, clip_end - clip_start)
    hook_y = round(canvas_height * 0.125)
    watermark_y = round(canvas_height * 0.925)

    if hook_text.strip():
        clean_hook = escape_ass_text(hook_text.strip().upper())
        hook_end = min(clip_duration, 4.5)
        events.append(
            f"Dialogue: 2,{format_ass_time(0)},{format_ass_time(hook_end)},Hook,,0,0,0,,{{\\an5\\pos({canvas_width // 2},{hook_y})}}{clean_hook}"
        )

    if watermark_text.strip():
        clean_wm = escape_ass_text(watermark_text.strip())
        events.append(
            f"Dialogue: 2,{format_ass_time(0)},{format_ass_time(clip_duration)},Watermark,,0,0,0,,{{\\an5\\pos({canvas_width // 2},{watermark_y})}}{clean_wm}"
        )

    for cue in cues:
        raw_start = float(cue.get("start", 0.0))
        raw_end = float(cue.get("end", 0.0))
        if raw_end <= clip_start or raw_start >= clip_end:
            continue

        rel_cue_start = max(0.0, raw_start - clip_start)
        rel_cue_end = min(clip_duration, raw_end - clip_start)
        if rel_cue_end - rel_cue_start < 0.05:
            continue

        words = cue.get("words") or []
        if not words:
            text_val = str(cue.get("text", "")).strip()
            if uppercase:
                text_val = text_val.upper()
            if text_val:
                events.append(
                    f"Dialogue: 1,{format_ass_time(rel_cue_start)},{format_ass_time(rel_cue_end)},Caption,,0,0,0,,{{\\an5\\pos({pos_x},{pos_y})}}{escape_ass_text(text_val)}"
                )
            continue

        valid_words = [
            w for w in words
            if float(w.get("end", 0.0)) > clip_start and float(w.get("start", 0.0)) < clip_end
        ]
        if not valid_words:
            continue

        for active_idx, active_w in enumerate(valid_words):
            w_start = max(rel_cue_start, float(active_w.get("start", raw_start)) - clip_start)
            if active_idx < len(valid_words) - 1:
                next_w_start = max(w_start + 0.04, float(valid_words[active_idx + 1].get("start", raw_end)) - clip_start)
                w_end = min(rel_cue_end, next_w_start)
            else:
                w_end = rel_cue_end

            if w_end - w_start < 0.03:
                w_end = min(rel_cue_end, w_start + 0.05)

            rendered_tokens: list[str] = []
            for idx, w in enumerate(valid_words):
                token_str = str(w.get("word", "")).strip()
                if uppercase:
                    token_str = token_str.upper()
                token_escaped = escape_ass_text(token_str)
                is_active = idx == active_idx
                is_emph = bool(w.get("emphasis", False))
                if is_active:
                    if pop_scale:
                        rendered_tokens.append(
                            f"{{\\c{highlight_ass}\\fscx114\\fscy114\\t(0,90,\\fscx100\\fscy100)}}{token_escaped}{{\\c{primary_ass}\\fscx100\\fscy100}}"
                        )
                    else:
                        rendered_tokens.append(
                            f"{{\\c{highlight_ass}}}{token_escaped}{{\\c{primary_ass}}}"
                        )
                elif is_emph:
                    rendered_tokens.append(
                        f"{{\\c{highlight_ass}}}{token_escaped}{{\\c{primary_ass}}}"
                    )
                else:
                    rendered_tokens.append(token_escaped)

            line_body = " ".join(rendered_tokens)
            events.append(
                f"Dialogue: 1,{format_ass_time(w_start)},{format_ass_time(w_end)},Caption,,0,0,0,,{{\\an5\\pos({pos_x},{pos_y})}}{line_body}"
            )

    return header + "\n".join(events) + ("\n" if events else "")

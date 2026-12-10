import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ass_generator import (
    chunk_words_into_lines,
    compute_keep_segments,
    format_ass_time,
    generate_ass_content,
    hex_to_ass_color,
    remap_cues_to_keep_segments,
)
from assembler_worker import (
    _align_tokens_from_script,
    plan_sequence_durations,
    speed_to_edge_rate,
)
from media_worker import detect_viral_hooks


class WorkerTests(unittest.TestCase):
    def test_hex_to_ass_color(self):
        self.assertEqual(hex_to_ass_color("#FACC15"), "&H0015CCFA")
        self.assertEqual(hex_to_ass_color("#FFFFFF", "40"), "&H40FFFFFF")

    def test_format_ass_time(self):
        self.assertEqual(format_ass_time(0), "0:00:00.00")
        self.assertEqual(format_ass_time(65.25), "0:01:05.25")

    def test_chunk_words_into_lines_breaks_on_length(self):
        words = [
            {"word": "This", "start": 0.0, "end": 0.2},
            {"word": "secret", "start": 0.2, "end": 0.5},
            {"word": "changes", "start": 0.5, "end": 0.9},
            {"word": "everything", "start": 0.9, "end": 1.4},
            {"word": "about", "start": 1.4, "end": 1.7},
            {"word": "CPM.", "start": 1.7, "end": 2.1},
        ]
        cues = chunk_words_into_lines(words, max_words_per_line=3)
        self.assertEqual(len(cues), 2)
        self.assertEqual(cues[0]["text"], "This secret changes")
        self.assertEqual(cues[1]["text"], "everything about CPM.")

    def test_compute_keep_segments_and_remap_cues(self):
        silences = [{"start": 2.0, "end": 4.0, "duration": 2.0}]
        keep = compute_keep_segments(0.0, 8.0, silences)
        self.assertEqual(keep, [(0.0, 2.0), (4.0, 8.0)])

        cues = [
            {
                "id": "c1",
                "start": 4.5,
                "end": 6.0,
                "text": "After silence",
                "words": [{"word": "After", "start": 4.5, "end": 5.2}],
            }
        ]
        remapped = remap_cues_to_keep_segments(cues, keep)
        self.assertEqual(remapped[0]["start"], 2.5)
        self.assertEqual(remapped[0]["end"], 4.0)
        self.assertEqual(remapped[0]["words"][0]["start"], 2.5)

    def test_generate_ass_content_supports_9_16_and_16_9(self):
        cues = [
            {
                "id": "line-1",
                "start": 1.0,
                "end": 2.4,
                "text": "Watch this clip",
                "words": [
                    {"word": "Watch", "start": 1.0, "end": 1.5, "emphasis": True},
                    {"word": "this", "start": 1.5, "end": 1.9, "emphasis": False},
                    {"word": "clip", "start": 1.9, "end": 2.4, "emphasis": False},
                ],
            }
        ]
        ass_vertical = generate_ass_content(
            cues=cues,
            clip_start=0.5,
            clip_end=5.0,
            style_config={"xPercent": 50, "yPercent": 72, "uppercase": True},
            hook_text="WAIT FOR IT",
            watermark_text="@ClipTester",
        )
        self.assertIn("WAIT FOR IT", ass_vertical)
        self.assertIn("@ClipTester", ass_vertical)
        self.assertIn("\\pos(540,1382)", ass_vertical)

        ass_wide = generate_ass_content(
            cues=cues,
            clip_start=0.5,
            clip_end=5.0,
            style_config={"xPercent": 50, "yPercent": 80, "uppercase": False},
            canvas_width=1920,
            canvas_height=1080,
        )
        self.assertIn("PlayResX: 1920", ass_wide)
        self.assertIn("PlayResY: 1080", ass_wide)
        self.assertIn("\\pos(960,864)", ass_wide)

    def test_detect_viral_hooks_returns_ranked_candidates(self):
        cues = [
            {"id": "1", "start": 0.0, "end": 3.0, "text": "Nobody tells you this secret mistake!"},
            {"id": "2", "start": 3.1, "end": 6.5, "text": "Here is why 99% of clips fail."},
            {"id": "3", "start": 12.0, "end": 15.0, "text": "Just a normal transition sentence."},
        ]
        hooks = detect_viral_hooks(cues, total_duration=20.0)
        self.assertGreaterEqual(len(hooks), 1)
        self.assertGreaterEqual(hooks[0]["score"], 68)

    def test_assembler_speed_alignment_and_loop_planning(self):
        self.assertEqual(speed_to_edge_rate(1.0), "+0%")
        self.assertEqual(speed_to_edge_rate(1.15), "+15%")
        self.assertEqual(speed_to_edge_rate(0.9), "-10%")

        aligned = _align_tokens_from_script(
            "TipzzNTrickz and AutomateUnit use n8n.",
            [
                {"word": "tipzntrickz", "start": 0.1, "end": 0.6},
                {"word": "and", "start": 0.6, "end": 0.8},
                {"word": "automate", "start": 0.8, "end": 1.3},
                {"word": "unit", "start": 1.3, "end": 1.6},
                {"word": "use", "start": 1.6, "end": 1.9},
                {"word": "n8n", "start": 1.9, "end": 2.4},
            ],
            total_duration=2.5,
        )
        self.assertTrue(any(w["word"].rstrip(".") == "n8n" for w in aligned))

        order = plan_sequence_durations([4.0, 4.0], target_duration=10.5, crossfade_sec=0.35)
        self.assertEqual(order, [0, 1, 0])


if __name__ == "__main__":
    unittest.main()

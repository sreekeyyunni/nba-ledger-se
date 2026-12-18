"""Offline fixtures only. Run python3 -m unittest discover -s tests -p test_film_tags.py"""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import film_tags as tags  # noqa: E402


class ReviewTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.data = Path(folder.name)
        self.output = self.data / "film_tags.json"
        self.reviews = self.data / "reviews"
        self.reviews.mkdir()
        self.path = self.reviews / "TEST1234567.json"
        self.url = "https://www.youtube.com/watch?v=TEST1234567"
        note = {"video_url": self.url,
                "video_title": "WIZARDS at CELTICS | FULL GAME HIGHLIGHTS | December 16, 2026"}
        notes = [note, note, dict(note, video_url="https://example.org/watch?v=TEST1234567")]
        (self.data / "film_room.json").write_text(json.dumps({"plays": notes}))
        (self.data / "game_lines.csv").write_text(
            "date,event,player,team,opp\n2026-12-16,101,Alex One,BOS,WAS\n"
            "2026-12-16,101,Blair Two,BOS,WAS\n2026-12-16,101,Casey Three,WAS,BOS\n")
        self.play = dict(ts=12, off_team="BOS", def_team="WAS", play_type="pnr_roll",
                         coverage="drop", player="Alex One", screener="Blair Two",
                         shooter="Blair Two", result="make", confidence=0.6)
        self.review = dict(model=tags.MODEL, complete=True, duration_s=60,
                           clip_url=self.url, plays=[self.play])

    def submit(self):
        self.path.write_text(json.dumps(self.review))
        tags.run(self.data, reviews=self.reviews)
        return tags.read(self.output)["plays"]

    def test_queue_does_not_turn_notes_into_plays(self):
        prompts = self.data / "prompts"
        tags.run(self.data, prepare=prompts)
        self.assertEqual([p.name for p in prompts.iterdir()], ["TEST1234567.txt"])
        self.assertEqual(tags.read(self.output)["plays"], [])

    def test_threshold_roster_order_and_repeat_runs(self):
        self.review["plays"].extend([dict(self.play, ts=4, confidence=0.59),
                                     dict(self.play, ts=6, player="Álex One"), self.play])
        expected = [dict(self.play, ts=t, clip_url=self.url, date="2026-12-16", game_id="101")
                    for t in (6, 12)]
        self.assertEqual(self.submit(), expected)
        original = self.output.read_bytes()
        self.submit()
        tags.run(self.data)
        self.assertEqual(self.output.read_bytes(), original)

    def test_reject_bad_rows_before_writing(self):
        self.submit()
        original = self.output.read_bytes()
        for field, value in [("ts", -1), ("ts", 60), ("confidence", float("nan")),
                             ("confidence", 1.1), ("confidence", True), ("coverage", "man"),
                             ("play_type", "P&R"), ("result", "jumper"), ("def_team", "BOS"),
                             ("player", "Casey Three"), ("screener", None), ("shooter", None)]:
            with self.subTest(field=field):
                self.review["plays"] = [dict(self.play, **{field: value})]
                with self.assertRaises(ValueError):
                    self.submit()
                self.assertEqual(self.output.read_bytes(), original)

    def test_unverified_source(self):
        for field, value in [("complete", False), ("model", "other"), ("clip_url", self.url+"X")]:
            with self.subTest(field=field):
                old = self.review[field]
                self.review[field] = value
                with self.assertRaises(ValueError):
                    self.submit()
                self.review[field] = old
        self.path = self.reviews / "not-in-feed.json"
        with self.assertRaises(ValueError):
            self.submit()
        self.assertFalse(self.output.exists())

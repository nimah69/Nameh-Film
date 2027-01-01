import json
import unittest
from pathlib import Path

from tools.validate_story import SCHEMA_PATH, load_json, validate

ROOT = Path(__file__).resolve().parents[1]


class StoryValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = load_json(SCHEMA_PATH)

    def test_all_current_project_stories_validate(self):
        for relative in (
            "prototype/story.json",
            "stories/eiffel-tower.json",
            "stories/voiceover-test.json",
        ):
            story = load_json(ROOT / relative)
            self.assertEqual(validate(story, self.schema), [], relative)

    def test_valid_fixture_passes(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        self.assertEqual(validate(story, self.schema), [])

    def test_invalid_fixture_fails_schema(self):
        story = load_json(ROOT / "examples" / "story.invalid.json")
        errors = validate(story, self.schema)
        self.assertTrue(errors)
        self.assertTrue(any("scale" in error for error in errors))

    def test_ground_misaligned_fixture_fails(self):
        story = load_json(ROOT / "tests" / "fixtures" / "ground-misaligned.json")
        errors = validate(story, self.schema)
        self.assertTrue(any("does not match background" in error for error in errors))

    def test_unknown_character_reference_fails(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        story["scenes"][0]["shots"][0]["actors"][0]["character"] = "missing-character"
        errors = validate(story, self.schema)
        self.assertTrue(any("unknown character" in error for error in errors))

    def test_action_outside_shot_fails(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        story["scenes"][0]["shots"][0]["actors"][0]["actions"][0]["end"] = 11
        errors = validate(story, self.schema)
        self.assertTrue(any("exceeds project duration" in error or "inside the shot" in error for error in errors))

    def test_voiceover_reference_passes(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        story["voiceover"] = {"asset": "voice-001", "start": 0, "gain": 1}
        self.assertEqual(validate(story, self.schema), [])

    def test_unknown_voiceover_asset_fails(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        story["voiceover"] = {"asset": "missing-voice", "start": 0}
        errors = validate(story, self.schema)
        self.assertTrue(any("voiceover: unknown audio asset" in error for error in errors))

    def test_duplicate_scene_id_fails(self):
        story = load_json(ROOT / "examples" / "story.valid.json")
        story["scenes"].append(dict(story["scenes"][0]))
        errors = validate(story, self.schema)
        self.assertTrue(any("duplicate id" in error for error in errors))


if __name__ == "__main__":
    unittest.main()

import json
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import generate_audio


class AudioGenerationTests(unittest.TestCase):
    def test_generates_three_valid_mono_pcm_wav_files(self):
        with tempfile.TemporaryDirectory() as temp:
            with patch.object(generate_audio, "ROOT", Path(temp)):
                generate_audio.generate_procedural_assets()
            expected = {
                "worksite-ambience.wav": 10.0,
                "footstep.wav": 0.42,
                "hammer-impact.wav": 0.38,
            }
            for name, duration in expected.items():
                with wave.open(str(Path(temp) / name), "rb") as wav:
                    self.assertEqual(wav.getnchannels(), 1)
                    self.assertEqual(wav.getsampwidth(), 2)
                    self.assertEqual(wav.getframerate(), 44100)
                    self.assertAlmostEqual(wav.getnframes() / wav.getframerate(), duration, places=2)

    def test_existing_voiceover_is_reused_without_tts(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            story_path = root / "story.json"
            voice_path = root / "audio" / "narration.wav"
            voice_path.parent.mkdir()
            voice_path.write_bytes(b"existing-audio")
            story = {
                "assets": {"audio": [{"id": "narration", "src": "audio/narration.wav", "kind": "voiceover"}]},
                "voiceover": {"asset": "narration"},
            }
            story_path.write_text(json.dumps(story), encoding="utf-8")
            with patch.object(generate_audio, "REPOSITORY_ROOT", root), patch.object(generate_audio.shutil, "which", return_value=None):
                result = generate_audio.generate_voiceover(story_path, story)
            self.assertEqual(result, voice_path)

    def test_missing_voiceover_fails_clearly_when_tts_is_unavailable(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            story_path = root / "story.json"
            story = {
                "project": {"language": "fa-IR"},
                "assets": {"audio": [{"id": "narration", "src": "audio/narration.wav", "kind": "voiceover"}]},
                "voiceover": {"asset": "narration", "text": "متن آزمایشی"},
            }
            with patch.object(generate_audio, "REPOSITORY_ROOT", root), patch.object(generate_audio.shutil, "which", return_value=None):
                with self.assertRaisesRegex(RuntimeError, "espeak-ng is not installed"):
                    generate_audio.generate_voiceover(story_path, story)

    def test_tts_uses_story_text_language_and_output_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            story_path = root / "story.json"
            story = {
                "assets": {"audio": [{"id": "narration", "src": "media/custom-name.wav", "kind": "voiceover"}]},
                "voiceover": {"asset": "narration", "text": "متن داستان", "language": "fa"},
            }
            def fake_run(command, check):
                output = Path(command[command.index("-w") + 1])
                output.parent.mkdir(parents=True, exist_ok=True)
                output.write_bytes(b"generated-audio")
            with patch.object(generate_audio, "REPOSITORY_ROOT", root), patch.object(generate_audio.shutil, "which", return_value="/usr/bin/espeak-ng"), patch.object(generate_audio.subprocess, "run", side_effect=fake_run) as run:
                result = generate_audio.generate_voiceover(story_path, story)
            self.assertEqual(result, root / "media" / "custom-name.wav")
            command = run.call_args.args[0]
            self.assertIn("fa", command)
            self.assertIn("متن داستان", command)
            self.assertEqual(command[command.index("-w") + 1], str(result))


if __name__ == "__main__":
    unittest.main()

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
                generate_audio.main()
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

if __name__ == "__main__":
    unittest.main()

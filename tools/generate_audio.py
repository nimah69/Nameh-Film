#!/usr/bin/env python3
"""Generate original, deterministic procedural sound effects for the demo."""
from __future__ import annotations
import math
import random
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "prototype" / "assets" / "audio"
RATE = 44100

def write_wav(name: str, duration: float, sample_fn) -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    count = int(RATE * duration)
    with wave.open(str(ROOT / name), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        frames = bytearray()
        for i in range(count):
            value = max(-1.0, min(1.0, sample_fn(i / RATE, i, count)))
            sample = int(value * 32767)
            frames.extend(sample.to_bytes(2, "little", signed=True))
        out.writeframes(frames)

def envelope(t: float, attack: float, decay: float) -> float:
    if t < 0 or t > decay:
        return 0.0
    return min(1.0, t / max(attack, 1e-5)) * math.exp(-5.0 * t / decay)

def main() -> None:
    rng = random.Random(731)
    noise = [rng.uniform(-1, 1) for _ in range(int(RATE * 10))]
    write_wav("worksite-ambience.wav", 10.0, lambda t, i, n:
        0.035 * (0.7 * noise[i] + 0.3 * math.sin(2 * math.pi * 83 * t)))
    write_wav("footstep.wav", 0.42, lambda t, i, n:
        envelope(t, 0.008, 0.22) * (
            0.48 * math.sin(2 * math.pi * (68 - 18 * t) * t) +
            0.16 * noise[i] if i < len(noise) else 0.0))
    write_wav("hammer-impact.wav", 0.38, lambda t, i, n:
        envelope(t, 0.0015, 0.24) * (
            0.62 * math.sin(2 * math.pi * 155 * t) +
            0.25 * math.sin(2 * math.pi * 620 * t) +
            0.12 * noise[i]))
    print(f"Generated procedural WAV assets in {ROOT}")

if __name__ == "__main__":
    main()

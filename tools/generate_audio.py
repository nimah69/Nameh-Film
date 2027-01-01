#!/usr/bin/env python3
"""Generate shared procedural audio and story-configured voiceover assets."""
from __future__ import annotations

import argparse
import math
import random
import shutil
import subprocess
import sys
import wave
from pathlib import Path
from typing import Any

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
ROOT = REPOSITORY_ROOT / "prototype" / "assets" / "audio"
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
            frames.extend(int(value * 32767).to_bytes(2, "little", signed=True))
        out.writeframes(frames)


def envelope(t: float, attack: float, decay: float) -> float:
    if t < 0 or t > decay:
        return 0.0
    return min(1.0, t / max(attack, 1e-5)) * math.exp(-5.0 * t / decay)


def generate_procedural_assets() -> None:
    rng = random.Random(731)
    noise = [rng.uniform(-1, 1) for _ in range(int(RATE * 10))]
    write_wav("worksite-ambience.wav", 10.0, lambda t, i, n:
        0.035 * (0.7 * noise[i] + 0.3 * math.sin(2 * math.pi * 83 * t)))
    write_wav("footstep.wav", 0.42, lambda t, i, n:
        envelope(t, 0.008, 0.22) * (
            0.48 * math.sin(2 * math.pi * (68 - 18 * t) * t) +
            0.16 * noise[i]))
    write_wav("hammer-impact.wav", 0.38, lambda t, i, n:
        envelope(t, 0.0015, 0.24) * (
            0.62 * math.sin(2 * math.pi * 155 * t) +
            0.25 * math.sin(2 * math.pi * 620 * t) +
            0.12 * noise[i]))
    print(f"Generated shared procedural WAV assets in {ROOT}")


def resolve_story_asset(story_path: Path, src: str) -> Path:
    candidate = (story_path.parent / src).resolve()
    try:
        candidate.relative_to(REPOSITORY_ROOT.resolve())
    except ValueError as exc:
        raise ValueError(f"Voiceover asset path escapes repository: {src}") from exc
    return candidate


def generate_voiceover(story_path: Path, story: dict[str, Any]) -> Path | None:
    """Reuse the configured voice file, or synthesize it from this story's data."""
    voiceover = story.get("voiceover")
    if not voiceover:
        return None

    assets = {item["id"]: item for item in story.get("assets", {}).get("audio", [])}
    asset_id = voiceover.get("asset")
    asset = assets.get(asset_id)
    if asset is None:
        raise ValueError(f"Voiceover references unknown audio asset: {asset_id!r}")
    if asset.get("kind") not in {"voiceover", "dialogue"}:
        raise ValueError(f"Voiceover asset {asset_id!r} must have kind 'voiceover' or 'dialogue'")

    output = resolve_story_asset(story_path, asset["src"])
    if output.is_file() and output.stat().st_size > 0:
        print(f"Using existing voiceover file: {output}")
        return output

    text = voiceover.get("text")
    language = voiceover.get("language") or story.get("project", {}).get("language", "").split("-")[0]
    if not isinstance(text, str) or not text.strip():
        raise ValueError(
            f"Voiceover file is missing ({output}) and story.voiceover.text is empty; "
            "add narration text to story.json or provide the audio file."
        )
    if not isinstance(language, str) or not language.strip():
        raise ValueError(
            f"Voiceover file is missing ({output}) and no TTS language is configured "
            "in story.voiceover.language or project.language."
        )

    tts = shutil.which("espeak-ng")
    if not tts:
        raise RuntimeError(
            f"Voiceover file is missing ({output}) and espeak-ng is not installed. "
            "Install espeak-ng or add the configured voiceover file."
        )

    output.parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(
            [tts, "-v", language, "-w", str(output), text.strip()],
            check=True,
        )
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(
            f"espeak-ng failed to synthesize voiceover using language {language!r}"
        ) from exc
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError(f"TTS completed without creating the configured voiceover file: {output}")
    print(f"Generated voiceover ({language}) from story.json: {output}")
    return output


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--story", required=True, type=Path, help="Story JSON; voiceover settings and output path are read from it")
    args = parser.parse_args(argv)
    story_path = args.story.expanduser().resolve()
    try:
        story_path.relative_to(REPOSITORY_ROOT.resolve())
        import json
        with story_path.open("r", encoding="utf-8") as handle:
            story = json.load(handle)
        generate_procedural_assets()
        generate_voiceover(story_path, story)
    except Exception as error:
        print(f"AUDIO GENERATION FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

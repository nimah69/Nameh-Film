#!/usr/bin/env python3
"""Mix story audio, duck effects under voiceover, and normalize to -16 LUFS / -1.5 dBTP."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


def run(command: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, check=True, capture_output=True, text=True)


def loudnorm_measure(ffmpeg: str, source: Path) -> dict[str, str]:
    result = run([
        ffmpeg, "-hide_banner", "-nostats", "-i", str(source),
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
        "-f", "null", "-"
    ])
    matches = re.findall(r"\{[^{}]*\}", result.stderr, flags=re.S)
    if not matches:
        raise RuntimeError("FFmpeg loudnorm did not return measurement JSON")
    data = json.loads(matches[-1])
    required = {"input_i", "input_tp", "input_lra", "input_thresh", "target_offset"}
    missing = required - data.keys()
    if missing:
        raise RuntimeError("Missing loudnorm measurements: " + ", ".join(sorted(missing)))
    return {key: str(data[key]) for key in required}


def audio_path(story_path: Path, assets: dict[str, dict[str, Any]], asset_id: str) -> Path:
    item = assets.get(asset_id)
    if item is None:
        raise ValueError(f"Unknown audio asset: {asset_id}")
    path = (story_path.parent / item["src"]).resolve()
    try:
        path.relative_to(ROOT.resolve())
    except ValueError as exc:
        raise ValueError(f"Audio asset escapes repository: {item['src']}") from exc
    if not path.is_file():
        raise FileNotFoundError(f"Audio asset not found: {path}")
    return path


def build_mix(ffmpeg: str, story_path: Path, story: dict[str, Any], output: Path) -> None:
    project_duration = float(story["project"]["duration"])
    assets = {item["id"]: item for item in story.get("assets", {}).get("audio", [])}
    cues = story.get("audioCues", [])
    voiceover = story.get("voiceover")
    if not cues and not voiceover:
        raise ValueError("Story must define audioCues or a voiceover to produce normalized audio")

    inputs = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error"]
    cue_labels: list[str] = []
    filters: list[str] = []
    for index, cue in enumerate(cues):
        path = audio_path(story_path, assets, cue["asset"])
        inputs.extend(["-i", str(path)])
        label = f"cue{index}"
        duration = float(cue["end"]) - float(cue["start"])
        delay = round(float(cue["start"]) * 1000)
        gain = float(cue.get("gain", 1.0))
        filters.append(
            f"[{index}:a]atrim=duration={duration:.6f},asetpts=PTS-STARTPTS,"
            f"volume={gain:.6f},adelay={delay}|{delay}[{label}]"
        )
        cue_labels.append(f"[{label}]")

    voice_index = None
    if voiceover:
        voice_path = audio_path(story_path, assets, voiceover["asset"])
        voice_index = len(cues)
        inputs.extend(["-i", str(voice_path)])
        start = float(voiceover.get("start", 0))
        delay = round(start * 1000)
        gain = float(voiceover.get("gain", 1.0))
        filters.append(
            f"[{voice_index}:a]asetpts=PTS-STARTPTS,volume={gain:.6f},"
            f"adelay={delay}|{delay},atrim=duration={project_duration:.6f}[voice]"
        )

    if cue_labels:
        filters.append(
            "".join(cue_labels) +
            f"amix=inputs={len(cue_labels)}:duration=longest:dropout_transition=0:normalize=0,"
            f"atrim=duration={project_duration:.6f}[bed]"
        )
        bed_label = "bed"
    else:
        filters.append(
            f"anullsrc=r=48000:cl=stereo,atrim=duration={project_duration:.6f}[bed]"
        )
        bed_label = "bed"

    if voice_index is not None:
        filters.append("[voice]asplit=2[voicekey][voicemix]")
        filters.append(
            f"[{bed_label}][voicekey]sidechaincompress=threshold=0.015:ratio=8:"
            "attack=20:release=350:makeup=1[ducked]"
        )
        filters.append(
            f"[ducked][voicemix]amix=inputs=2:duration=longest:dropout_transition=0:"
            f"normalize=0,atrim=duration={project_duration:.6f}[mix]"
        )
    else:
        filters.append(f"[{bed_label}]anull[mix]")

    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="nameh-audio-") as temp:
        raw = Path(temp) / "mix.wav"
        command = inputs + [
            "-filter_complex", ";".join(filters), "-map", "[mix]",
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(raw)
        ]
        run(command)

        measured = loudnorm_measure(ffmpeg, raw)
        normalized = Path(temp) / "normalized.wav"
        ffmpeg_measurement_names = {
            "input_i": "measured_I",
            "input_tp": "measured_TP",
            "input_lra": "measured_LRA",
            "input_thresh": "measured_thresh",
            "target_offset": "offset",
        }
        measured_args = ":".join(
            f"{ffmpeg_measurement_names[key]}={value}" for key, value in measured.items()
        )
        second_pass = (
            "loudnorm=I=-16:TP=-1.5:LRA=11:"
            + measured_args
            + ":linear=true:print_format=json"
        )
        try:
            run([
                ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(raw), "-af", second_pass,
                "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(normalized)
            ])
        except subprocess.CalledProcessError:
            # A linear solution is not always mathematically possible; dynamic loudnorm
            # still uses the first-pass measurements and preserves the requested targets.
            second_pass = (
                "loudnorm=I=-16:TP=-1.5:LRA=11:"
                + measured_args
                + ":linear=false:print_format=json"
            )
            run([
                ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(raw), "-af", second_pass,
                "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(normalized)
            ])
        shutil.copy2(normalized, output)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--story", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    story_path = args.story.expanduser().resolve()
    try:
        story_path.relative_to(ROOT.resolve())
        with story_path.open("r", encoding="utf-8") as handle:
            story = json.load(handle)
        build_mix(shutil.which("ffmpeg") or "ffmpeg", story_path, story, args.output.expanduser().resolve())
    except Exception as error:
        print(f"AUDIO MIX FAILED: {error}", file=sys.stderr)
        return 1
    print(f"Normalized audio created: {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Validate a Nameh Film story.json against schema and cross-reference rules."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

try:
    from jsonschema import Draft202012Validator
except ImportError:
    print("Dependency missing: install requirements-dev.txt (python -m pip install -r requirements-dev.txt)", file=sys.stderr)
    raise SystemExit(2)

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schemas" / "story.schema.json"
SUPPORTED_ACTIONS = {"idle", "walk", "turn", "reach", "hammer", "react", "talk"}


def load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def semantic_errors(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    project = data["project"]
    duration = project["duration"]
    assets = data["assets"]

    def unique(items: list[dict[str, Any]], label: str) -> set[str]:
        ids = [item["id"] for item in items]
        seen: set[str] = set()
        for item_id in ids:
            if item_id in seen:
                errors.append(f"{label}: duplicate id '{item_id}'")
            seen.add(item_id)
        return seen

    character_ids = unique(assets["characters"], "assets.characters")
    background_ids = unique(assets["backgrounds"], "assets.backgrounds")
    audio_ids = unique(assets.get("audio", []), "assets.audio")
    scene_ids = unique(data["scenes"], "scenes")
    if len(scene_ids) != len(data["scenes"]):
        pass

    def check_interval(start: float, end: float, label: str, limit: float) -> None:
        if start >= end:
            errors.append(f"{label}: start ({start}) must be less than end ({end})")
        if end > limit:
            errors.append(f"{label}: end ({end}) exceeds project duration ({limit})")

    for scene in data["scenes"]:
        check_interval(scene["start"], scene["end"], f"scene {scene['id']}", duration)
        if scene["background"] not in background_ids:
            errors.append(f"scene {scene['id']}: unknown background '{scene['background']}'")
        unique(scene["shots"], f"scene {scene['id']}.shots")
        target_ids = unique(scene.get("targets", []), f"scene " + scene["id"] + ".targets")
        for shot in scene["shots"]:
            check_interval(shot["start"], shot["end"], f"shot {shot['id']}", duration)
            if shot["start"] < scene["start"] or shot["end"] > scene["end"]:
                errors.append(f"shot {shot['id']}: interval must be inside scene {scene['id']}")
            background = next((item for item in assets["backgrounds"] if item["id"] == scene["background"]), None)
            for actor in shot["actors"]:
                if actor["character"] not in character_ids:
                    errors.append(f"shot {shot['id']}: unknown character '{actor['character']}'")
                if background is not None and abs(actor["y"] - background["ground"]["y"]) > 0.5:
                    errors.append(
                        f"داستان «{project['title']}»، صحنه «{scene['id']}»، "
                        f"زمان {shot['start']:.3f}s: پای شخصیت «{actor['character']}» "
                        f"روی خط زمین پس‌زمینه «{background['id']}» نیست "
                        f"(پای={actor['y']}، سطح={background['ground']['y']})."
                    )
                for action in actor["actions"]:
                    if action.get("target") and action["target"] not in target_ids:
                        errors.append(
                            f"داستان «{project['title']}»، صحنه «{scene['id']}»، "
                            f"زمان {action['start']:.3f}s: هدف «{action['target']}» تعریف نشده است."
                        )
                    check_interval(action["start"], action["end"], f"action {action['type']} in shot {shot['id']}", duration)
                    if action["start"] < shot["start"] or action["end"] > shot["end"]:
                        errors.append(f"action {action['type']} in shot {shot['id']}: interval must be inside the shot")
                    if action["type"] not in SUPPORTED_ACTIONS:
                        errors.append(f"unsupported action type '{action['type']}'")

    for cue in data.get("audioCues", []):
        check_interval(cue["start"], cue["end"], f"audio cue {cue['asset']}", duration)
        if cue["asset"] not in audio_ids:
            errors.append(f"audio cue: unknown audio asset '{cue['asset']}'")

    voiceover = data.get("voiceover")
    if voiceover:
        voice_asset = next((item for item in assets.get("audio", []) if item["id"] == voiceover["asset"]), None)
        if voice_asset is None:
            errors.append(f"voiceover: unknown audio asset '{voiceover['asset']}'")
        elif voice_asset["kind"] not in {"voiceover", "dialogue"}:
            errors.append(f"voiceover asset '{voiceover['asset']}' must have kind 'voiceover' or 'dialogue'")
        if voiceover.get("start", 0) >= duration:
            errors.append("voiceover: start must be before project duration")

    for subtitle in data.get("subtitles", []):
        check_interval(subtitle["start"], subtitle["end"], "subtitle", duration)

    return errors


def asset_path_errors(data: dict[str, Any], story_path: Path) -> list[str]:
    """Resolve story assets relative to the story and reject missing/out-of-repo files."""
    errors: list[str] = []
    story_path = story_path.resolve()
    root = ROOT.resolve()

    def checked(path_value: str, base: Path, label: str) -> Path | None:
        candidate = (base / path_value).resolve()
        try:
            candidate.relative_to(root)
        except ValueError:
            errors.append(f"{label}: asset path escapes repository: {path_value}")
            return None
        if not candidate.is_file():
            errors.append(f"{label}: asset file not found: {candidate.relative_to(root)}")
            return None
        return candidate

    assets = data.get("assets", {})
    for item in assets.get("backgrounds", []):
        checked(item["src"], story_path.parent, f"background {item['id']}")
    for item in assets.get("audio", []):
        checked(item["src"], story_path.parent, f"audio {item['id']}")
    for item in assets.get("characters", []):
        manifest_path = checked(item["manifest"], story_path.parent, f"character {item['id']} manifest")
        if manifest_path is None:
            continue
        try:
            manifest = load_json(manifest_path)
        except (OSError, json.JSONDecodeError) as exc:
            errors.append(f"character {item['id']} manifest: could not read JSON: {exc}")
            continue
        if manifest.get("type") == "vector-svg" and isinstance(manifest.get("src"), str):
            checked(manifest["src"], manifest_path.parent, f"character {item['id']} SVG")
        elif manifest.get("type") == "sprite-sheet":
            sprite = manifest.get("spriteSheet", {})
            if isinstance(sprite.get("src"), str):
                checked(sprite["src"], manifest_path.parent, f"character {item['id']} sprite sheet")
    return errors


def validate(data: Any, schema: dict[str, Any]) -> list[str]:
    validator = Draft202012Validator(schema)
    errors = [
        f"schema at {'/'.join(map(str, error.absolute_path)) or '<root>'}: {error.message}"
        for error in validator.iter_errors(data)
    ]
    if not errors and isinstance(data, dict):
        errors.extend(semantic_errors(data))
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("story", nargs="?", default="examples/story.valid.json", help="Path to story JSON")
    parser.add_argument("--check-assets", action="store_true", help="Check that referenced asset files exist inside the repository")
    args = parser.parse_args()
    story_path = Path(args.story)
    if not story_path.is_absolute():
        story_path = Path.cwd() / story_path
    try:
        schema = load_json(SCHEMA_PATH)
        data = load_json(story_path)
        errors = validate(data, schema)
        if args.check_assets and not errors and isinstance(data, dict):
            errors.extend(asset_path_errors(data, story_path))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Could not read JSON: {exc}", file=sys.stderr)
        return 2
    if errors:
        print(f"INVALID: {story_path}")
        for error in errors:
            print(f"- {error}")
        return 1
    print(f"VALID: {story_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

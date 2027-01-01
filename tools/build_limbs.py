"""Build articulated profile limbs from one character manifest.

Usage:
    python tools/build_limbs.py path/to/character.json

The profile SVG path, joint pivots, arm coordinates, and palette are all
read from the supplied manifest. No character-specific paths or coordinates
are embedded in this tool.
"""
import argparse
import json
import re
from pathlib import Path


def segment(start, end, fill, width, outline, outline_width):
    line = (
        f'x1="{start[0]}" y1="{start[1]}" '
        f'x2="{end[0]}" y2="{end[1]}" stroke-linecap="round"'
    )
    return (
        f'<line {line} stroke="{outline}" stroke-width="{width + outline_width}"/>'
        f'<line {line} stroke="{fill}" stroke-width="{width}"/>'
    )


def group_end(svg, start):
    depth = 0
    for match in re.finditer(r"<g\b|</g>", svg[start:]):
        depth += 1 if match.group() != "</g>" else -1
        if depth == 0:
            return start + match.end()
    raise ValueError("Unclosed SVG group")


def replace_group(svg, name, replacement):
    marker = f'<g data-rig="{name}"'
    start = svg.find(marker)
    if start < 0:
        raise ValueError(f"Missing SVG rig group: {name}")
    return svg[:start] + replacement + svg[group_end(svg, start):]


def build(manifest_path):
    manifest_path = manifest_path.resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    profile = manifest["views"]["profile"]
    locomotion = profile["locomotion"]
    palette = locomotion["palette"]
    svg_path = (manifest_path.parent / profile["src"]).resolve()
    svg = svg_path.read_text(encoding="utf-8")

    outline = palette["outline"]
    hand_outline = palette["handOutline"]
    outline_width = palette.get("outlineWidth", 7)
    hand_radius = palette.get("handRadius", 11)
    for side in ("near", "far"):
        colors = palette[side]
        joints = locomotion["joints"][side]
        hip, knee, ankle = (
            joints[key]["pivot"] for key in ("thigh", "shin", "ankle")
        )

        ankle_marker = f'<g data-rig="profile-ankle-{side}"'
        ankle_start = svg.find(ankle_marker)
        if ankle_start < 0:
            raise ValueError(f"Missing SVG ankle group: {side}")
        foot = svg[ankle_start:group_end(svg, ankle_start)]
        leg = (
            f'<g data-rig="profile-leg-{side}">'
            f'<g data-rig="profile-thigh-{side}">'
            f'{segment(hip, knee, colors["thigh"], 24, outline, outline_width)}'
            f'<g data-rig="profile-shin-{side}">'
            f'{segment(knee, ankle, colors["shin"], 20, outline, outline_width)}'
            f'{foot}</g></g></g>'
        )
        svg = replace_group(svg, f"profile-leg-{side}", leg)

        arm = locomotion["arms"][side]
        shoulder = [arm["shoulder"]["x"], arm["shoulder"]["y"]]
        elbow = [arm["elbow"]["x"], arm["elbow"]["y"]]
        wrist = [arm["wrist"]["x"], arm["wrist"]["y"]]
        hand = (
            f'<g data-rig="profile-hand-{side}">'
            f'<circle cx="{wrist[0]}" cy="{wrist[1]}" r="{hand_radius}" '
            f'fill="{colors["skin"]}" stroke="{hand_outline}" stroke-width="5"/>'
            f'</g>'
        )
        arm_group = (
            f'<g data-rig="profile-arm-{side}">'
            f'{segment(shoulder, elbow, colors["sleeve"], 20, outline, outline_width)}'
            f'<g data-rig="profile-forearm-{side}">'
            f'{segment(elbow, wrist, colors["skin"], 15, outline, outline_width)}'
            f'{hand}</g></g>'
        )
        svg = replace_group(svg, f"profile-arm-{side}", arm_group)
        profile["rig"][f"profile-arm-{side}"]["pivot"] = shoulder
        profile["rig"][f"profile-forearm-{side}"]["pivot"] = elbow

    svg_path.write_text(svg, encoding="utf-8")
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="path to a character JSON manifest")
    args = parser.parse_args()
    build(args.manifest)


if __name__ == "__main__":
    main()

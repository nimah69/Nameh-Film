"""Draw every profile limb as a round-capped segment from joint pivot to joint pivot,
so adjacent parts stay connected at any angle, for any character manifest."""
import json, re, sys
from pathlib import Path

ARMS = {"near": ((192, 196), (200, 242), (206, 284)), "far": ((172, 196), (166, 242), (164, 284))}
COLORS = {"near": ("#214662", "#28516f", "#e0a52e", "#d99d75"), "far": ("#17334b", "#1d405b", "#8b5c20", "#94684f")}

def seg(a, b, fill, w):
    line = f'x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke-linecap="round"'
    return f'<line {line} stroke="#18364e" stroke-width="{w+7}"/><line {line} stroke="{fill}" stroke-width="{w}"/>'

def group_end(svg, start):
    depth = 0
    for m in re.finditer(r"<g\b|</g>", svg[start:]):
        depth += 1 if m.group() != "</g>" else -1
        if depth == 0:
            return start + m.end()

def replace_group(svg, name, new):
    a = svg.index(f'<g data-rig="{name}"')
    return svg[:a] + new + svg[group_end(svg, a):]

def build(manifest_path, svg_path):
    m = json.loads(manifest_path.read_text(encoding="utf-8"))
    view, svg = m["views"]["profile"], svg_path.read_text(encoding="utf-8")
    for side, (thigh_c, shin_c, sleeve, skin) in COLORS.items():
        joints = view["locomotion"]["joints"][side]
        hip, knee, ankle = (joints[k]["pivot"] for k in ("thigh", "shin", "ankle"))
        a = svg.index(f'<g data-rig="profile-ankle-{side}"')
        foot = svg[a:group_end(svg, a)]
        svg = replace_group(svg, f"profile-leg-{side}",
            f'<g data-rig="profile-leg-{side}"><g data-rig="profile-thigh-{side}">{seg(hip, knee, thigh_c, 24)}'
            f'<g data-rig="profile-shin-{side}">{seg(knee, ankle, shin_c, 20)}{foot}</g></g></g>')
        s, e, w = ARMS[side]
        svg = replace_group(svg, f"profile-arm-{side}",
            f'<g data-rig="profile-arm-{side}">{seg(s, e, sleeve, 20)}'
            f'<g data-rig="profile-forearm-{side}">{seg(e, w, skin, 15)}'
            f'<g data-rig="profile-hand-{side}"><circle cx="{w[0]}" cy="{w[1]}" r="11" fill="{skin}" stroke="#704c20" stroke-width="5"/></g></g></g>')
        view["rig"][f"profile-arm-{side}"]["pivot"] = list(s)
        view["rig"][f"profile-forearm-{side}"]["pivot"] = list(e)
    svg_path.write_text(svg, encoding="utf-8")
    manifest_path.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

d = Path("prototype/assets/characters/construction-worker")
for suffix in ("", "-short", "-tall", "-head"):
    build(d / f"character{suffix}.json", d / f"profile{suffix}.svg")

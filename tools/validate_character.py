#!/usr/bin/env python3
"""Validate a Nameh Film character manifest and its referenced local assets."""
from __future__ import annotations
import argparse,json,xml.etree.ElementTree as ET
from pathlib import Path
from jsonschema import Draft202012Validator
ROOT=Path(__file__).resolve().parents[1]
SCHEMA=json.loads((ROOT/"schemas"/"character.schema.json").read_text(encoding="utf-8"))
def validate(path:Path)->list[str]:
 try:data=json.loads(path.read_text(encoding="utf-8"))
 except (OSError,json.JSONDecodeError) as exc:return [f"Could not read manifest: {exc}"]
 errors=[f"schema: {'/'.join(map(str,e.absolute_path)) or '<root>'}: {e.message}" for e in Draft202012Validator(SCHEMA).iter_errors(data)]
 if errors:return errors
 refs=[]
 if data["type"]=="vector-svg":refs.append((data["src"],True))
 else:
  refs.append((data["spriteSheet"]["src"],False));capacity=data["spriteSheet"]["columns"]*data["spriteSheet"]["rows"]
  for name,clip in data["animations"].items():
   if clip["start"]+clip["count"]>capacity:errors.append(f"animation {name}: frames exceed sprite-sheet capacity ({capacity})")
 for relative,is_svg in refs:
  target=(path.parent/relative).resolve()
  if not target.is_relative_to(path.parent.resolve()):errors.append(f"asset path escapes manifest directory: {relative}");continue
  if not target.is_file():errors.append(f"missing asset: {relative}")
  elif is_svg:
   try:
    root=ET.parse(target).getroot()
    if root.tag.split("}")[-1]!="svg":errors.append(f"asset is not SVG: {relative}")
    if data.get("rig"):
     expected={name.replace("armFront","arm-front").replace("armBack","arm-back").replace("legFront","leg-front").replace("legBack","leg-back") for name in data["rig"]}
     actual={node.attrib.get("data-rig") for node in root.iter() if node.attrib.get("data-rig")}
     missing=expected-actual
     if missing:errors.append("rig joints missing from SVG: "+", ".join(sorted(missing)))
   except ET.ParseError as exc:errors.append(f"invalid SVG {relative}: {exc}")
 return errors
def main()->int:
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("manifest",help="Path to character.json");args=parser.parse_args()
 path=Path(args.manifest)
 if not path.is_absolute():path=Path.cwd()/path
 errors=validate(path)
 if errors:
  print("INVALID:",path)
  for error in errors:print("-",error)
  return 1
 print("VALID:",path);return 0
if __name__=="__main__":raise SystemExit(main())

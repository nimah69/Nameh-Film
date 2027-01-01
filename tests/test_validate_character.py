import json,tempfile,unittest
from pathlib import Path
from tools.validate_character import validate
ROOT=Path(__file__).resolve().parents[1]
class CharacterManifestTests(unittest.TestCase):
 def test_human_worker_manifest_and_svg_are_valid(self):
  self.assertEqual(validate(ROOT/"prototype/assets/characters/construction-worker/character.json"),[])
 def test_sprite_sheet_example_schema_is_valid_but_missing_art_is_reported(self):
  with tempfile.TemporaryDirectory() as tmp:
   folder=Path(tmp);manifest=json.loads((ROOT/"examples/character-spritesheet.example.json").read_text(encoding="utf-8"))
   path=folder/"character.json";path.write_text(json.dumps(manifest),encoding="utf-8");errors=validate(path)
   self.assertTrue(any("missing asset" in error for error in errors));self.assertFalse(any("schema:" in error for error in errors))
 def test_sprite_sheet_clip_cannot_exceed_grid(self):
  with tempfile.TemporaryDirectory() as tmp:
   folder=Path(tmp);(folder/"sheet.png").write_bytes(b"not decoded by validator")
   manifest={"format":"nameh-character-1","id":"bad","type":"sprite-sheet","width":10,"height":10,"groundAnchorY":9,"spriteSheet":{"src":"sheet.png","frameWidth":10,"frameHeight":10,"columns":2,"rows":2},"animations":{"idle":{"start":0,"count":5,"fps":2,"loop":True}}}
   path=folder/"character.json";path.write_text(json.dumps(manifest),encoding="utf-8")
   self.assertTrue(any("capacity" in error for error in validate(path)))
 def test_manifest_rig_must_exist_in_svg(self):
  with tempfile.TemporaryDirectory() as tmp:
   folder=Path(tmp);(folder/"character.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><g data-rig="head"/></svg>',encoding="utf-8")
   manifest={"format":"nameh-character-1","id":"broken-rig","type":"vector-svg","src":"character.svg","viewBox":"0 0 10 10","width":10,"height":10,"groundAnchorY":9,"rig":{"head":{"pivot":[5,5]},"armFront":{"pivot":[5,5]}}}
   path=folder/"character.json";path.write_text(json.dumps(manifest),encoding="utf-8")
   self.assertTrue(any("rig joints missing" in error for error in validate(path)))
if __name__=="__main__":unittest.main()

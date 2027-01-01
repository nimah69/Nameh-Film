# Layout preflight fixtures

Run each fixture with the same renderer used for production:

```bash
node tools/render_prototype.mjs --story tests/fixtures/character-out-of-frame.json
node tools/render_prototype.mjs --story tests/fixtures/tool-out-of-frame.json
node tools/render_prototype.mjs --story tests/fixtures/ground-misaligned.json
node tools/render_prototype.mjs --story tests/fixtures/scene-text-overlap.json
```

Each command is expected to exit non-zero before frame export. The diagnostic must include the story title, scene ID, and first failing frame time.

| Fixture | Expected failure |
|---|---|
| character-out-of-frame.json | Character bounds leave the 1080×1920 frame |
| tool-out-of-frame.json | The character's hand tool leaves the frame |
| ground-misaligned.json | Actor foot anchor differs from the background's `groundY` |
| scene-text-overlap.json | Background scene text intersects an active subtitle |

The fixtures intentionally fail. They are regression inputs, not production stories.

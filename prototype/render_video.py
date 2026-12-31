#!/usr/bin/env python3
"""Render prototype/story.json to a silent MP4 using deterministic SVG frames."""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import shutil
import subprocess
import sys
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.async_api import async_playwright

PROTOTYPE_DIR = Path(__file__).resolve().parent
REPOSITORY_DIR = PROTOTYPE_DIR.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format: str, *_args: object) -> None:
        pass


async def render(output: Path) -> None:
    story_path = PROTOTYPE_DIR / "story.json"
    with story_path.open("r", encoding="utf-8") as handle:
        story = json.load(handle)

    project = story.get("project", {})
    duration = project.get("duration")
    fps = project.get("fps")
    if not isinstance(duration, (int, float)) or duration <= 0:
        raise ValueError("project.duration must be a positive number")
    if not isinstance(fps, (int, float)) or fps <= 0 or fps > 60:
        raise ValueError("project.fps must be between 0 and 60")
    frame_count = math.ceil(duration * fps)
    if frame_count < 1 or frame_count > 3600:
        raise ValueError("Render frame count must be between 1 and 3600")

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is not installed or not available on PATH")

    output.parent.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0),
        partial(QuietHandler, directory=str(PROTOTYPE_DIR)),
    )
    server_thread = Thread(target=server.serve_forever, daemon=True)
    server_thread.start()
    base_url = f"http://127.0.0.1:{server.server_address[1]}/"

    try:
        with tempfile.TemporaryDirectory(prefix="nameh-film-frames-") as temp:
            frame_dir = Path(temp)
            async with async_playwright() as playwright:
                browser = await playwright.chromium.launch()
                try:
                    page = await browser.new_page(
                        viewport={"width": 1080, "height": 1920},
                        device_scale_factor=1,
                    )
                    await page.goto(base_url, wait_until="networkidle")
                    await page.wait_for_function(
                        "() => window.__NAMEH_FILM_RENDER__ || "
                        "document.querySelector('#status')?.classList.contains('error')",
                        timeout=30000,
                    )
                    ready = await page.evaluate(
                        "() => Boolean(window.__NAMEH_FILM_RENDER__)"
                    )
                    if not ready:
                        message = await page.locator("#status").inner_text()
                        raise RuntimeError(f"Animation app failed to load: {message}")

                    await page.add_style_tag(content="""
                        html, body {
                          width: 1080px !important;
                          height: 1920px !important;
                          min-height: 1920px !important;
                          overflow: hidden !important;
                        }
                        .app {
                          display: block !important;
                          width: 1080px !important;
                          max-width: none !important;
                          margin: 0 !important;
                          padding: 0 !important;
                        }
                        .viewer {
                          width: 1080px !important;
                          height: 1920px !important;
                          max-height: none !important;
                          aspect-ratio: auto !important;
                          margin: 0 !important;
                          border: 0 !important;
                          border-radius: 0 !important;
                        }
                        .viewer > svg {
                          display: block !important;
                          width: 1080px !important;
                          height: 1920px !important;
                        }
                        .subtitle {
                          font-size: 48px !important;
                          line-height: 1.6 !important;
                          padding: 22px 18px !important;
                        }
                    """)
                    await page.evaluate(
                        "() => document.fonts.ready.then(() => true)"
                    )
                    viewer = page.locator(".viewer")
                    for index in range(frame_count):
                        timestamp = index / fps
                        await page.evaluate(
                            "(time) => window.__NAMEH_FILM_RENDER__.renderAt(time)",
                            timestamp,
                        )
                        frame_path = frame_dir / f"frame_{index:06d}.png"
                        await viewer.screenshot(
                            path=str(frame_path),
                            animations="disabled",
                            scale="css",
                        )
                        if (index + 1) % 30 == 0 or index + 1 == frame_count:
                            print(f"Rendered {index + 1}/{frame_count} frames")
                finally:
                    await browser.close()

            # Generate original WAV effects, then mix story cues against the video timeline.
            subprocess.run(
                [sys.executable, str(REPOSITORY_DIR / "tools" / "generate_audio.py")],
                check=True,
            )
            audio_assets = {
                item["id"]: PROTOTYPE_DIR / item["src"]
                for item in story.get("assets", {}).get("audio", [])
            }
            cues = story.get("audioCues", [])
            command = [
                ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                "-framerate", str(fps), "-i", str(frame_dir / "frame_%06d.png"),
            ]
            for cue in cues:
                asset_path = audio_assets.get(cue["asset"])
                if asset_path is None or not asset_path.is_file():
                    raise FileNotFoundError(f"Audio asset not found: {cue['asset']} ({asset_path})")
                command.extend(["-i", str(asset_path)])

            filters = []
            labels = []
            for index, cue in enumerate(cues, start=1):
                label = f"a{index}"
                duration = cue["end"] - cue["start"]
                delay_ms = round(cue["start"] * 1000)
                gain = cue.get("gain", 1.0)
                filters.append(
                    f"[{index}:a]atrim=duration={duration:.6f},"
                    f"asetpts=PTS-STARTPTS,volume={gain:.4f},"
                    f"adelay={delay_ms}|{delay_ms}[{label}]"
                )
                labels.append(f"[{label}]")

            if labels:
                filters.append(
                    "".join(labels) +
                    f"amix=inputs={len(labels)}:duration=longest:dropout_transition=0:normalize=0,"
                    f"atrim=duration={project.get('duration'):.6f},alimiter=limit=0.95[aout]"
                )
                command.extend([
                    "-filter_complex", ";".join(filters),
                    "-map", "0:v:0", "-map", "[aout]",
                    "-c:a", "aac", "-b:a", "192k",
                ])
            else:
                command.extend(["-map", "0:v:0", "-an"])

            command.extend([
                "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output),
            ])
            subprocess.run(command, check=True)
    finally:
        server.shutdown()
        server.server_close()
        server_thread.join(timeout=3)

    print(f"MP4 created: {output}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        default=str(REPOSITORY_DIR / "dist" / "nameh-film.mp4"),
        help="Output MP4 path",
    )
    args = parser.parse_args()
    output = Path(args.output).expanduser().resolve()
    try:
        asyncio.run(render(output))
    except Exception as error:
        print(f"RENDER FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Render prototype/story.json to an MP4 with deterministic SVG frames and audio."""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import re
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


async def render(output: Path, story_path: Path) -> None:
    story_path = story_path.expanduser().resolve()
    try:
        story_path.relative_to(REPOSITORY_DIR)
    except ValueError as exc:
        raise ValueError("--story must point to a file inside the repository") from exc
    if not story_path.is_file():
        raise FileNotFoundError(f"Story file not found: {story_path}")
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
        partial(QuietHandler, directory=str(REPOSITORY_DIR)),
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
                    story_url = "/" + story_path.relative_to(REPOSITORY_DIR).as_posix()
                    await page.goto(base_url + "prototype/?story=" + story_url, wait_until="networkidle")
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
                    await page.evaluate("() => window.__NAMEH_FILM_RENDER__.preflight()")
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

            # Build a 4x4 storyboard contact sheet from evenly sampled rendered frames.
            frame_sheet = output.with_name(output.stem + "-framesheet.jpg")
            sample_rate = 16.0 / float(duration)
            subprocess.run(
                [
                    ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                    "-framerate", str(fps), "-i", str(frame_dir / "frame_%06d.png"),
                    "-vf", f"fps={sample_rate},scale=270:-1,tile=4x4:padding=8:margin=8",
                    "-frames:v", "1", str(frame_sheet),
                ],
                check=True,
            )
            print(f"Storyboard contact sheet created: {frame_sheet}")

            audio_cues = story.get("audioCues") or []
            has_audio = bool(audio_cues or story.get("voiceover"))
            if has_audio:
                # Voiceover-only stories must enter the same normalized audio pipeline.
                subprocess.run([sys.executable, str(REPOSITORY_DIR / "tools" / "generate_audio.py"), "--story", str(story_path)], check=True)
                normalized_audio = frame_dir / "normalized-audio.wav"
                subprocess.run([sys.executable, str(REPOSITORY_DIR / "tools" / "mix_story_audio.py"), "--story", str(story_path), "--output", str(normalized_audio)], check=True)
                command = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-framerate", str(fps), "-i", str(frame_dir / "frame_%06d.png"), "-i", str(normalized_audio), "-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "320k"]
            else:
                print("Story has no audio cues or voiceover; rendering a silent MP4.")
                command = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-framerate", str(fps), "-i", str(frame_dir / "frame_%06d.png"), "-map", "0:v:0", "-an"]
            command.extend(["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)])
            subprocess.run(command, check=True)

            # Verify the encoded file and report objective loudness metrics.
            probe = subprocess.run(
                [
                    shutil.which("ffprobe") or "ffprobe",
                    "-v", "error", "-show_entries",
                    "format=duration:stream=codec_type,codec_name,sample_rate,channels",
                    "-of", "json", str(output),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            metadata = json.loads(probe.stdout)
            streams = metadata.get("streams", [])
            audio_streams = [stream for stream in streams if stream.get("codec_type") == "audio"]
            if has_audio and not audio_streams:
                raise RuntimeError("Rendered MP4 has no audio stream")
            if not has_audio and audio_streams:
                raise RuntimeError("Silent story unexpectedly produced an audio stream")
            actual_duration = float(metadata.get("format", {}).get("duration", 0))
            if abs(actual_duration - float(project.get("duration"))) > (1 / float(fps)) + 0.05:
                raise RuntimeError(
                    f"Rendered duration {actual_duration:.3f}s does not match "
                    f"project duration {float(project.get('duration')):.3f}s"
                )
            if audio_streams:
                print(
                    "Verified MP4: "
                    f"{actual_duration:.3f}s, audio={audio_streams[0].get('codec_name')}, "
                    f"sample_rate={audio_streams[0].get('sample_rate')}, "
                    f"channels={audio_streams[0].get('channels')}"
                )
            else:
                print(f"Verified silent MP4: {actual_duration:.3f}s, no audio stream")
            if has_audio:
                loudness = subprocess.run([ffmpeg, "-hide_banner", "-i", str(output), "-filter_complex", "ebur128=peak=true", "-f", "null", "-"], check=True, capture_output=True, text=True)
                summary = loudness.stderr.rsplit("Summary:", 1)
                if len(summary) != 2:
                    raise RuntimeError("Loudness summary not found")
                metrics = {}
                for line in summary[1].splitlines():
                    stripped = line.strip()
                    if stripped.startswith(("I:", "LRA:", "Peak:")):
                        print(f"Audio measurement: {stripped}")
                        key, _, value = stripped.partition(":")
                        metrics[key] = value.strip()
                missing = {"I", "LRA", "Peak"} - metrics.keys()
                if missing:
                    raise RuntimeError("Missing loudness metrics: " + ", ".join(sorted(missing)))

                def metric_number(key: str) -> float:
                    match = re.search(r"[-+]?\d+(?:\.\d+)?", metrics[key])
                    if not match:
                        raise RuntimeError(f"Could not parse numeric loudness metric {key}: {metrics[key]}")
                    return float(match.group(0))

                integrated_lufs = metric_number("I")
                peak_dbfs = metric_number("Peak")
                if abs(integrated_lufs - (-16.0)) > 0.5:
                    raise RuntimeError(f"Audio loudness validation failed: {integrated_lufs:.2f} LUFS; required -16 LUFS ±0.5 LU")
                if peak_dbfs > -1.4:
                    raise RuntimeError(f"Audio true-peak validation failed: {peak_dbfs:.2f} dBTP; required <= -1.5 dBTP (0.1 dB measurement tolerance)")
                print(f"Audio validation passed: {integrated_lufs:.2f} LUFS, {peak_dbfs:.2f} dBTP")
            else:
                print("Silent MP4 validation passed: no audio stream.")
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
    parser.add_argument(
        "--story", default=str(PROTOTYPE_DIR / "story.json"),
        help="Story JSON path; asset paths are resolved relative to this file",
    )
    args = parser.parse_args()
    output = Path(args.output).expanduser().resolve()
    story_path = Path(args.story)
    if not story_path.is_absolute():
        story_path = Path.cwd() / story_path
    try:
        asyncio.run(render(output, story_path))
    except Exception as error:
        print(f"RENDER FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

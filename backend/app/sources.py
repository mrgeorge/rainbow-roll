"""Resolve an input (song title / YouTube URL / Spotify URL) to a local wav file."""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request

CACHE_DIR = os.path.join(tempfile.gettempdir(), "rainbowroll_cache")
SAMPLE_RATE = 22050


def _cache_key(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:16]


def _is_spotify(url: str) -> bool:
    return "open.spotify.com" in url or url.startswith("spotify:")


def _spotify_title(url: str) -> str:
    """Resolve a Spotify track/album URL to its title via the public oEmbed endpoint.

    No auth required; we only use the human-readable title to search elsewhere.
    """
    oembed = "https://open.spotify.com/oembed?url=" + urllib.parse.quote(url, safe="")
    with urllib.request.urlopen(oembed, timeout=15) as resp:  # noqa: S310
        data = json.load(resp)
    return data.get("title", "").strip()


def resolve_audio(query: str | None = None, url: str | None = None) -> tuple[str, str]:
    """Return (wav_path, resolved_title).

    - query: plain song title -> yt-dlp `ytsearch1`.
    - url: YouTube URL -> direct; Spotify URL -> oEmbed title -> ytsearch1.
    """
    os.makedirs(CACHE_DIR, exist_ok=True)

    title = ""
    if url and _is_spotify(url):
        title = _spotify_title(url)
        target = f"ytsearch1:{title}"
    elif url:
        target = url
        title = url
    elif query:
        title = query
        target = f"ytsearch1:{query}"
    else:
        raise ValueError("resolve_audio needs a query or url")

    key = _cache_key(target)
    wav_path = os.path.join(CACHE_DIR, f"{key}.wav")
    if os.path.exists(wav_path):
        return wav_path, title or key

    # Download bestaudio and transcode to 22.05kHz mono wav via yt-dlp+ffmpeg.
    out_tmpl = os.path.join(CACHE_DIR, f"{key}.%(ext)s")
    cmd = [
        "yt-dlp",
        # YouTube serves JS "n challenges"; let yt-dlp fetch its EJS solver and run
        # it under a local JS runtime (deno). Without this, downloads 500 with
        # "This video is not available". Cached after first fetch.
        "--remote-components", "ejs:github",
        "-f", "bestaudio",
        "--no-playlist",
        "-x", "--audio-format", "wav",
        "--postprocessor-args", f"ffmpeg:-ar {SAMPLE_RATE} -ac 1",
        "--print", "after_move:title",
        "-o", out_tmpl,
        target,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"yt-dlp failed: {proc.stderr[-800:]}")

    printed = proc.stdout.strip().splitlines()
    if printed and not title:
        title = printed[-1]
    elif printed and (url and not _is_spotify(url)):
        title = printed[-1]

    if not os.path.exists(wav_path):
        raise RuntimeError(f"yt-dlp produced no wav at {wav_path}")
    return wav_path, _clean_title(title) or key


def _clean_title(title: str) -> str:
    return re.sub(r"\s+", " ", title).strip()

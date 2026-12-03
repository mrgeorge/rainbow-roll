"""Optional source separation via Demucs (heavy; only used when a stem is requested).

Installed via the `separate` extra: `uv sync --extra separate` (pulls in torch).
Uses the 6-stem model (htdemucs_6s): drums, bass, other, vocals, guitar, piano.
Separation runs once per source file and is cached on disk, so switching stems only
re-runs the (cheap) transcription, not the (expensive) separation.
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
import tempfile

MODEL = "htdemucs_6s"
STEMS = ("drums", "bass", "other", "vocals", "guitar", "piano")
# Stems worth transcribing as a melody (drums excluded — unpitched).
MELODIC_STEMS = ("vocals", "bass", "guitar", "piano", "other")

_OUT_ROOT = os.path.join(tempfile.gettempdir(), "rainbowroll_demucs")


def _content_key(wav_path: str) -> str:
    """Hash the file contents so identical audio reuses the same separation, even
    when it arrives under different filenames (e.g. a re-stem of a saved source)."""
    h = hashlib.sha1()
    with open(wav_path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def separate_stems(wav_path: str) -> dict[str, str]:
    """Split `wav_path` into stems; return {stem_name: wav_path}. Cached by content.

    Returns {} if Demucs isn't installed or fails — callers fall back to the full mix.
    """
    key = _content_key(wav_path)
    stem_dir = os.path.join(_OUT_ROOT, MODEL, key)
    paths = {s: os.path.join(stem_dir, f"{s}.wav") for s in STEMS}

    if all(os.path.exists(p) for p in paths.values()):
        return paths  # cache hit — skip the expensive separation

    # Feed Demucs a stable, content-named input so its output folder is the cache key.
    src_dir = os.path.join(_OUT_ROOT, "_src")
    os.makedirs(src_dir, exist_ok=True)
    src = os.path.join(src_dir, f"{key}.wav")
    if not os.path.exists(src):
        shutil.copyfile(wav_path, src)

    cmd = [sys.executable, "-m", "demucs", "-n", MODEL, "-o", _OUT_ROOT, src]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        return {}
    return {s: p for s, p in paths.items() if os.path.exists(p)}


def stem_audio(wav_path: str, stem: str) -> str:
    """Return the path to the requested stem, or the original mix if unavailable."""
    if stem in (None, "", "mix"):
        return wav_path
    stems = separate_stems(wav_path)
    return stems.get(stem, wav_path)

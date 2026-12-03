"""MT3 transcription engine: run YourMT3 in an isolated subprocess, return note dicts.

YourMT3's pinned deps conflict with the main backend, so it runs out-of-process via
`uv run --with …` (scripts/mt3_worker.py). This module only needs `pretty_midi` (the
`mt3` extra) to parse the worker's MIDI back into the project's note-dict shape; the
heavy ML stack lives entirely in the subprocess overlay.
"""

from __future__ import annotations

import os
import subprocess
import tempfile
import uuid

# Pinned overlay for the worker (see project memory: yourmt3 needs transformers 4.41.2).
# Kept here, not in pyproject, so the conflicting stack never enters the main env.
MT3_DEPS = [
    "mt3-infer[torch]",
    "transformers==4.41.2",
    "numpy==1.26.4",
    "pytorch-lightning",
    "torchmetrics",
    "einops",
    "mir_eval",
    "mirdata",
    "jams",
    "smart_open",
    "scikit-learn",
    "matplotlib",
    "deprecated",
]

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_WORKER = os.path.join(_BACKEND_DIR, "scripts", "mt3_worker.py")


def _run_worker(wav_path: str, model: str, device: str) -> str:
    """Run the isolated worker; return the path to the MIDI it wrote."""
    out_mid = os.path.join(tempfile.gettempdir(), f"mt3_{uuid.uuid4().hex[:12]}.mid")
    cmd = ["uv", "run"]
    for dep in MT3_DEPS:
        cmd += ["--with", dep]
    cmd += ["python", _WORKER, "--in", wav_path, "--out", out_mid,
            "--model", model, "--device", device]

    proc = subprocess.run(cmd, cwd=_BACKEND_DIR, capture_output=True, text=True)
    if proc.returncode != 0 or not os.path.exists(out_mid):
        raise RuntimeError(f"MT3 worker failed (exit {proc.returncode}):\n{proc.stderr[-1200:]}")
    return out_mid


def notes_from_midi(mid_path: str) -> list[dict]:
    """Parse a multi-track .mid into flat note dicts {start,end,pitch,amplitude,track,is_drum}."""
    import pretty_midi  # noqa: PLC0415

    pm = pretty_midi.PrettyMIDI(mid_path)
    notes: list[dict] = []
    for inst in pm.instruments:
        name = inst.name or (
            "drums" if inst.is_drum else pretty_midi.program_to_instrument_name(inst.program)
        )
        for n in inst.notes:
            notes.append({
                "start": float(n.start),
                "end": float(n.end),
                "pitch": int(n.pitch),
                "amplitude": n.velocity / 127.0,
                "track": name,
                "is_drum": bool(inst.is_drum),
            })
    notes.sort(key=lambda n: n["start"])
    return notes


def transcribe_mt3(wav_path: str, model: str = "yourmt3", device: str = "cpu") -> list[dict]:
    """Transcribe audio with YourMT3 → flat multi-track note dicts (drums included).

    Melody reduction is done separately by app.mt3_post.melody_from_tracks so callers can
    also use the full multi-track output (future per-instrument view).
    """
    mid = _run_worker(wav_path, model, device)
    try:
        return notes_from_midi(mid)
    finally:
        try:
            os.remove(mid)
        except OSError:
            pass

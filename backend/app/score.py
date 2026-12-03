"""Assemble quantized notes into the Score contract (+ a source-audio copy)."""

from __future__ import annotations

import os
import shutil

from .colors import color_for_pitch_class, note_name, octave
from .models import Note, Score

BEATS_PER_MEASURE = 4  # 4/4 assumed in v1


def build_score(
    notes: list[dict],
    *,
    score_id: str,
    title: str,
    tempo: float,
    key: str,
    artifact_dir: str | None = None,
    source_wav: str | None = None,
) -> Score:
    """Build the Score JSON and (optionally) keep a copy of the source audio."""
    built: list[Note] = []
    for n in notes:
        midi = int(n["pitch"])
        pc = midi % 12
        built.append(
            Note(
                midi=midi,
                name=note_name(midi),
                octave=octave(midi),
                pitchClass=pc,
                color=color_for_pitch_class(pc),
                startBeat=float(n["startBeat"]),
                durationBeats=float(n["durationBeats"]),
                startSec=float(n["startSec"]),
                durSec=float(n["durSec"]),
                measure=int(n["startBeat"] // BEATS_PER_MEASURE) + 1,
            )
        )

    audio_url = None
    if artifact_dir and source_wav and os.path.exists(source_wav):
        os.makedirs(artifact_dir, exist_ok=True)
        # Keep a copy of the original audio so the UI can play it back / re-stem it.
        shutil.copyfile(source_wav, os.path.join(artifact_dir, f"{score_id}.wav"))
        audio_url = f"/api/score/{score_id}.wav"

    return Score(
        id=score_id,
        title=title,
        tempo=tempo,
        timeSignature=(4, 4),
        key=key,
        notes=built,
        audioUrl=audio_url,
    )

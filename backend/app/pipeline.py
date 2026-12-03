"""Orchestrate one wav → Score run through the (unit-tested) stages.

  wav → [pick stem] → transcribe → reduce_to_melody → quantize → transpose → build_score
"""

from __future__ import annotations

import os
import tempfile
import uuid

from .melody import reduce_to_melody
from .models import Score
from .quantize import (
    estimate_tempo_key,
    quantize_notes,
    snap_to_key,
    transpose_to_white_key,
)
from .score import build_score
from .transcribe import BASS_BAND, MELODY_BAND, transcribe

ARTIFACT_DIR = os.path.join(tempfile.gettempdir(), "rainbowroll_artifacts")


def wav_to_score(
    wav_path: str,
    *,
    title: str,
    stem: str = "mix",
    engine: str = "basic-pitch",
) -> Score:
    """Full pipeline for an already-resolved wav file.

    `stem` selects which Demucs source to transcribe ('mix' = no separation;
    'vocals'/'bass'/'guitar'/'piano'/'other'). Separation is cached per source file.
    `engine` selects the transcriber: 'basic-pitch' (default, fast, in-process) or 'mt3'
    (YourMT3 in an isolated subprocess; multi-track → predominant-voice melody).
    """
    audio = wav_path
    if stem and stem != "mix":
        from .separate import stem_audio  # noqa: PLC0415

        audio = stem_audio(wav_path, stem)

    if engine == "mt3":
        from . import mt3_post  # noqa: PLC0415
        from .mt3_engine import transcribe_mt3  # noqa: PLC0415

        notes = transcribe_mt3(audio)
        melody = mt3_post.melody_from_tracks(notes)
    else:
        # Bass lives below the melody band; everything else uses the melodic range.
        band = BASS_BAND if stem == "bass" else MELODY_BAND
        raw = transcribe(audio, *band)
        melody = reduce_to_melody(raw)

    tempo, key = estimate_tempo_key(audio)
    quantized = quantize_notes(melody, tempo)
    quantized = snap_to_key(quantized, key)  # snap near-misses into the real key first
    quantized, key = transpose_to_white_key(quantized, key)  # then move to all-white home

    return build_score(
        quantized,
        score_id=uuid.uuid4().hex[:12],
        title=title,
        tempo=tempo,
        key=key,
        artifact_dir=ARTIFACT_DIR,
        source_wav=wav_path,  # original mix (pre-Demucs) so the user hears the real song
    )

"""Shared Score/Note contract returned to the frontend.

Mirror of frontend/src/types.ts — keep the two in sync.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class Note(BaseModel):
    midi: int
    name: str          # letter name, e.g. "G"
    octave: int        # scientific pitch octave (middle C = 4)
    pitchClass: int    # 0..11 (C=0)
    color: str         # hex color for the pitch class
    startBeat: float
    durationBeats: float
    startSec: float
    durSec: float
    measure: int       # 1-based


class Score(BaseModel):
    id: str
    title: str
    tempo: float                 # BPM
    timeSignature: tuple[int, int]
    key: str
    notes: list[Note]
    audioUrl: str | None = None  # the original source audio (for "hear the original")


# Which Demucs source to transcribe. 'mix' = no separation (default, fast).
Stem = Literal["mix", "vocals", "bass", "guitar", "piano", "other"]

# Transcription engine. 'basic-pitch' = fast, in-process. 'mt3' = YourMT3 in an isolated
# subprocess (multi-track → predominant-voice melody); slower, needs the `mt3` extra.
Engine = Literal["basic-pitch", "mt3"]


class TranscribeRequest(BaseModel):
    query: str | None = None  # song title -> ytsearch
    url: str | None = None    # YouTube or Spotify URL
    stem: Stem = "mix"
    engine: Engine = "basic-pitch"


class RecordRequest(BaseModel):
    seconds: float | None = None  # fixed-duration capture; None for manual start/stop
    stem: Stem = "mix"
    engine: Engine = "basic-pitch"

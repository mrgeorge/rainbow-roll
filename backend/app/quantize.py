"""Snap melody notes to a beat grid and estimate tempo + key.

`quantize_notes` is pure (takes tempo + grid explicitly) so it is unit-testable
without audio. `estimate_tempo_key` does the librosa/music21 audio analysis.
"""

from __future__ import annotations

import math

# Coarse grid for a beginner: snap to eighth notes (0.5 beat).
DEFAULT_GRID = 0.5
MIN_DUR_BEATS = 0.5


def quantize_notes(
    notes: list[dict],
    tempo: float,
    grid: float = DEFAULT_GRID,
    min_dur_beats: float = MIN_DUR_BEATS,
) -> list[dict]:
    """Convert second-based notes to beat positions snapped to `grid`.

    Returns notes with added `startBeat` / `durationBeats` (and adjusted
    `startSec`/`durSec` to match the snapped grid). Tempo is BPM.
    """
    if tempo <= 0:
        tempo = 120.0
    sec_per_beat = 60.0 / tempo

    out: list[dict] = []
    for n in notes:
        start_beat = round((n["start"] / sec_per_beat) / grid) * grid
        end_beat = round((n["end"] / sec_per_beat) / grid) * grid
        dur_beats = max(end_beat - start_beat, min_dur_beats)

        m = dict(n)
        m["startBeat"] = start_beat
        m["durationBeats"] = dur_beats
        m["startSec"] = start_beat * sec_per_beat
        m["durSec"] = dur_beats * sec_per_beat
        out.append(m)

    # Resolve any collisions created by snapping: keep order, push starts forward.
    out.sort(key=lambda n: n["startBeat"])
    cleaned: list[dict] = []
    for n in out:
        if cleaned:
            prev_end = cleaned[-1]["startBeat"] + cleaned[-1]["durationBeats"]
            if n["startBeat"] < prev_end:
                n["startBeat"] = prev_end
                sec_per_beat = 60.0 / tempo
                n["startSec"] = n["startBeat"] * sec_per_beat
        cleaned.append(n)
    return cleaned


_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_MAJOR = (0, 2, 4, 5, 7, 9, 11)
_MINOR = (0, 2, 3, 5, 7, 8, 10)  # natural minor


def _scale_pcs(key: str) -> set[int] | None:
    """Pitch-classes of the scale for a key string like 'G minor' / 'Eb major'."""
    parts = key.split()
    if not parts:
        return None
    root = parts[0][0].upper()
    if root not in _PC:
        return None
    pc = _PC[root]
    if len(parts[0]) > 1:
        pc += 1 if parts[0][1] in "#♯" else -1 if parts[0][1] in "b♭" else 0
    intervals = _MINOR if (len(parts) > 1 and parts[1].lower().startswith("min")) else _MAJOR
    return {(pc + i) % 12 for i in intervals}


def snap_to_key(notes: list[dict], key: str) -> list[dict]:
    """Nudge out-of-key notes to the nearest in-scale pitch (≤2 semitones).

    Turns basic-pitch's near-misses into the 'right' note, so the melody sounds correct
    even when transcription is slightly off. Preserves octave; only the pitch class moves.
    """
    scale = _scale_pcs(key)
    if not scale:
        return notes
    for n in notes:
        p = int(n["pitch"])
        if p % 12 in scale:
            continue
        for d in (1, 2):  # search nearest, preferring down on a tie
            if (p - d) % 12 in scale:
                n["pitch"] = p - d
                break
            if (p + d) % 12 in scale:
                n["pitch"] = p + d
                break
    return notes


def _root_pc(key: str) -> int | None:
    parts = key.split()
    if not parts or parts[0][0].upper() not in _PC:
        return None
    pc = _PC[parts[0][0].upper()]
    if len(parts[0]) > 1:
        pc += 1 if parts[0][1] in "#♯" else -1 if parts[0][1] in "b♭" else 0
    return pc % 12


def transpose_to_white_key(notes: list[dict], key: str) -> tuple[list[dict], str]:
    """Transpose so the home key uses only white keys (C major / A minor).

    This is how we *minimize* sharps/flats for a beginner: every diatonic note becomes
    a natural (one of the 7 colors), so black appears only for the rare chromatic note.
    Returns (transposed_notes, new_key). Picks the nearest transposition (≤6 semitones).
    """
    pc = _root_pc(key)
    if pc is None:
        return notes, key
    is_minor = key.lower().endswith("minor") or " min" in key.lower()
    target = 9 if is_minor else 0  # A natural-minor / C major are all white keys
    shift = ((target - pc + 6) % 12) - 6
    for n in notes:
        n["pitch"] = int(n["pitch"]) + shift
    return notes, ("A minor" if is_minor else "C major")


def estimate_tempo_key(wav_path: str) -> tuple[float, str]:
    """Estimate (tempo_bpm, key_string) from an audio file.

    Heavy imports are local so unit tests of the pure functions stay fast.
    """
    import librosa  # noqa: PLC0415
    import numpy as np  # noqa: PLC0415

    y, sr = librosa.load(wav_path, sr=22050, mono=True)
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(np.atleast_1d(tempo)[0])
    if not math.isfinite(tempo) or tempo <= 0:
        tempo = 120.0

    # Correct octave errors (librosa often reports half/double tempo). Fold into a
    # human range so durations and the grid land sensibly.
    while tempo < 65:
        tempo *= 2
    while tempo > 180:
        tempo /= 2

    key = _estimate_key(y, sr)
    return tempo, key


def _estimate_key(y, sr) -> str:
    """Krumhansl-Schmuckler key estimation from a chroma vector."""
    import librosa  # noqa: PLC0415
    import numpy as np  # noqa: PLC0415

    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    profile = chroma.mean(axis=1)

    # Major/minor key profiles (Krumhansl).
    major = np.array(
        [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
    )
    minor = np.array(
        [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
    )
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

    best = (-1.0, "C", "major")
    for i in range(12):
        maj_corr = float(np.corrcoef(profile, np.roll(major, i))[0, 1])
        min_corr = float(np.corrcoef(profile, np.roll(minor, i))[0, 1])
        if maj_corr > best[0]:
            best = (maj_corr, names[i], "major")
        if min_corr > best[0]:
            best = (min_corr, names[i], "minor")
    return f"{best[1]} {best[2]}"

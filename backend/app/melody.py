"""Reduce a polyphonic note list to a single monophonic melody line.

Pure function over plain note dicts so it is trivially unit-testable with no audio.
A "raw note" is a dict: {start, end, pitch, amplitude}.
"""

from __future__ import annotations

# Notes shorter than this (seconds) are treated as transcription blips and dropped.
MIN_NOTE_SEC = 0.06


def reduce_to_melody(
    notes: list[dict],
    min_note_sec: float = MIN_NOTE_SEC,
    collapse: bool = False,
) -> list[dict]:
    """Collapse overlapping notes into one sounding note at a time.

    Heuristic: melody is the *highest* pitch sounding (works well for lead lines and
    for Demucs-isolated vocals, which are already near-monophonic). We sweep onset
    order, and when a new note starts while another is held, the higher pitch wins and
    the lower is truncated. The result has no two notes overlapping in time.
    """
    if not notes:
        return []

    clean = [n for n in notes if (n["end"] - n["start"]) >= min_note_sec]
    if not clean:
        return []

    clean.sort(key=lambda n: (n["start"], -n["pitch"]))

    result: list[dict] = []
    for n in clean:
        start, end, pitch = n["start"], n["end"], n["pitch"]
        if not result:
            result.append(dict(n))
            continue

        prev = result[-1]
        if start >= prev["end"]:
            # No overlap — straightforward next note.
            result.append(dict(n))
            continue

        # Overlap with the previously kept note.
        if pitch > prev["pitch"]:
            # New note is the melody now: truncate prev to end where this begins.
            prev["end"] = start
            if (prev["end"] - prev["start"]) < min_note_sec:
                result.pop()  # prev shrank to nothing; drop it
            # Only keep the audible tail of this note (past prev, already handled).
            result.append(dict(n))
        else:
            # New note is lower (harmony/bass): keep it only for the slice that
            # extends past prev, otherwise discard it entirely.
            if end > prev["end"]:
                tail = dict(n)
                tail["start"] = prev["end"]
                if (tail["end"] - tail["start"]) >= min_note_sec:
                    result.append(tail)
            # else fully masked — drop.

    # Final cleanup: enforce strictly non-overlapping, sorted by start.
    result.sort(key=lambda n: n["start"])
    cleaned: list[dict] = []
    for n in result:
        if cleaned and n["start"] < cleaned[-1]["end"]:
            n["start"] = cleaned[-1]["end"]
        if (n["end"] - n["start"]) >= min_note_sec:
            cleaned.append(n)

    # Merge fragmented repeats of the same pitch (basic-pitch sometimes re-onsets a
    # held note). Octave-collapse is opt-in only: it flattens legitimate octave leaps
    # (e.g. a phrase that jumps up an octave), so it's reserved for a future "simplify"
    # mode rather than applied to every transcription.
    if collapse:
        cleaned = collapse_octaves(cleaned)
    cleaned = merge_repeats(cleaned, min_note_sec)
    return cleaned


def _weighted_center(notes: list[dict]) -> float:
    """Duration-weighted median pitch — the sustained melody dominates over blips."""
    items = sorted((n["pitch"], n["end"] - n["start"]) for n in notes)
    total = sum(w for _, w in items)
    acc = 0.0
    for pitch, w in items:
        acc += w
        if acc >= total / 2:
            return pitch
    return items[-1][0]


def collapse_octaves(notes: list[dict]) -> list[dict]:
    """Fold notes that sit more than ~a tritone from the center into the center octave.

    Preserves pitch class (shifts by whole octaves), so a note keeps its letter/color
    and only moves to the nearest octave — removing octave-jump noise.
    """
    if len(notes) < 2:
        return notes
    center = _weighted_center(notes)
    for n in notes:
        k = round((center - n["pitch"]) / 12)
        n["pitch"] = n["pitch"] + 12 * k
    return notes


def merge_repeats(notes: list[dict], min_note_sec: float, gap: float = 0.04) -> list[dict]:
    """Merge consecutive same-pitch notes separated by only a tiny gap."""
    merged: list[dict] = []
    for n in notes:
        if merged and merged[-1]["pitch"] == n["pitch"] and (n["start"] - merged[-1]["end"]) < gap:
            merged[-1]["end"] = n["end"]
        else:
            merged.append(dict(n))
    return [m for m in merged if (m["end"] - m["start"]) >= min_note_sec]

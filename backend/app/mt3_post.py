"""Post-process YourMT3 multi-track output into one clean, beginner-playable melody.

YourMT3 returns several instrument tracks (Strings / Guitar / Synth Lead / …), each
itself polyphonic and with imperfect labels + instrument leakage. Turning that into a
single melody line is two problems:

  1. *Which* track carries the tune  -> `rank_tracks` scores tracks by melodic salience.
  2. A clean line *within* that track -> `extract_melody` (skyline / predominant + cleanup).

Pure functions over plain note dicts ({start, end, pitch, amplitude, track, is_drum}) so
they're unit-testable without audio, like the rest of the pipeline.
"""

from __future__ import annotations

import statistics

from .melody import collapse_octaves, merge_repeats, reduce_to_melody

# Where a singable lead line lives (~G3..C6). Used only to *score* tracks, not to filter.
MELODY_LO, MELODY_HI = 55, 84


def group_tracks(notes: list[dict]) -> dict[str, list[dict]]:
    """Group flat MT3 notes by their instrument-track name, dropping drums."""
    tracks: dict[str, list[dict]] = {}
    for n in notes:
        if n.get("is_drum"):
            continue
        tracks.setdefault(n.get("track", "?"), []).append(n)
    return tracks


def _span(notes: list[dict]) -> tuple[float, float]:
    return min(n["start"] for n in notes), max(n["end"] for n in notes)


def _union_time(notes: list[dict]) -> float:
    """Total wall-clock time with at least one note sounding (overlaps counted once)."""
    merged: list[list[float]] = []
    for s, e in sorted((n["start"], n["end"]) for n in notes):
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return sum(e - s for s, e in merged)


def track_salience(notes: list[dict], piece_dur: float) -> tuple[float, dict]:
    """Score how much a track looks like *the melody*. Returns (score, features).

    Favors: notes in the singing register, coverage across the WHOLE piece (so a brief
    6-note flourish can't win), and low polyphony (a melody is closer to monophonic than
    chordal accompaniment). `poly` is average simultaneous voices *while sounding*.
    """
    if not notes:
        return 0.0, {}
    pitches = [n["pitch"] for n in notes]
    in_band = sum(MELODY_LO <= p <= MELODY_HI for p in pitches) / len(pitches)
    sounding = _union_time(notes)
    busy = sum(n["end"] - n["start"] for n in notes)
    poly = busy / max(sounding, 1e-6)
    cov = sounding / max(piece_dur, 1e-6)
    score = cov * in_band / poly
    feats = {
        "n": len(notes),
        "med_pitch": int(statistics.median(pitches)),
        "in_band": round(in_band, 2),
        "poly": round(poly, 2),
        "cov": round(cov, 2),
    }
    return score, feats


def rank_tracks(notes: list[dict]) -> list[dict]:
    """Rank pitched tracks by melodic salience (best first). Coverage is vs the whole piece."""
    pitched = [n for n in notes if not n.get("is_drum")]
    if not pitched:
        return []
    lo, hi = _span(pitched)
    piece_dur = max(hi - lo, 1e-6)
    ranked = []
    for name, tnotes in group_tracks(notes).items():
        score, feats = track_salience(tnotes, piece_dur)
        ranked.append({"name": name, "score": score, "feats": feats, "notes": tnotes})
    ranked.sort(key=lambda t: -t["score"])
    return ranked


def _median_smooth(seq: list[int | None], radius: int) -> list[int | None]:
    """Median-filter a per-frame pitch sequence (ignoring gaps) to kill 1-frame flickers."""
    out: list[int | None] = []
    for i in range(len(seq)):
        window = [seq[j] for j in range(max(0, i - radius), min(len(seq), i + radius + 1))
                  if seq[j] is not None]
        out.append(int(statistics.median(window)) if window else None)
    return out


def melody_from_tracks(
    notes: list[dict], track: str | None = None, method: str = "predominant"
) -> list[dict]:
    """Full track→melody selection: pick the lead track (salience, or `track` override)
    then extract a monophonic line. `predominant` is the ear-validated default.
    """
    ranked = rank_tracks(notes)
    if not ranked:
        return []
    chosen = None
    if track:
        chosen = next((r for r in ranked if track.lower() in r["name"].lower()), None)
    chosen = chosen or ranked[0]
    return extract_melody(chosen["notes"], method)


def predominant_melody(
    notes: list[dict], frame: float = 0.06, min_note_sec: float = 0.1, smooth: int = 0
) -> list[dict]:
    """Frame-based predominant-pitch line: per frame, take the loudest sounding note.

    Unlike skyline (always the *highest* pitch), this follows the most *prominent* voice,
    which tracks a melody buried under higher harmony notes. `smooth` (frame radius)
    median-filters the per-frame pitches so a momentarily-louder harmony note doesn't
    poke a one-frame hole in the line. Consecutive equal-pitch frames merge into notes.
    """
    if not notes:
        return []
    lo, hi = _span(notes)
    nframes = int((hi - lo) / frame) + 1
    seq: list[int | None] = []
    for i in range(nframes):
        t0, t1 = lo + i * frame, lo + (i + 1) * frame
        cur = [n for n in notes if n["start"] < t1 and n["end"] > t0]
        seq.append(max(cur, key=lambda n: (n.get("amplitude", 0.5), n["pitch"]))["pitch"] if cur else None)

    if smooth:
        seq = _median_smooth(seq, smooth)

    out: list[dict] = []
    i = 0
    while i < len(seq):
        if seq[i] is None:
            i += 1
            continue
        j = i
        while j + 1 < len(seq) and seq[j + 1] == seq[i]:
            j += 1
        start, end = lo + i * frame, lo + (j + 1) * frame
        if end - start >= min_note_sec:
            out.append({"start": start, "end": end, "pitch": seq[i], "amplitude": 0.85})
        i = j + 1
    return out


def extract_melody(
    notes: list[dict],
    method: str = "skyline",
    *,
    collapse: bool = False,
    min_note_sec: float = 0.08,
    smooth: int = 0,
) -> list[dict]:
    """Reduce a (polyphonic) track to one monophonic line.

    method='skyline'      -> highest sounding pitch wins (reduce_to_melody).
    method='predominant'  -> loudest sounding pitch wins (predominant_melody); `smooth`
                             median-filters the frame sequence.
    collapse=True          -> fold octave jumps into one register + merge repeats
                              (de-noises octave-doubled strings).
    """
    src = [dict(n) for n in notes]
    line = predominant_melody(src, min_note_sec=min_note_sec, smooth=smooth) \
        if method == "predominant" else reduce_to_melody(src, min_note_sec=min_note_sec)
    if collapse:
        line = collapse_octaves(line)
        line = merge_repeats(line, min_note_sec)
    return line

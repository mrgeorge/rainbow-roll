from app.melody import reduce_to_melody


def test_empty():
    assert reduce_to_melody([]) == []


def test_drops_blips():
    notes = [{"start": 0.0, "end": 0.02, "pitch": 60, "amplitude": 1.0}]
    assert reduce_to_melody(notes) == []


def test_non_overlapping_passthrough():
    notes = [
        {"start": 0.0, "end": 0.5, "pitch": 60, "amplitude": 1.0},
        {"start": 0.5, "end": 1.0, "pitch": 62, "amplitude": 1.0},
    ]
    out = reduce_to_melody(notes)
    assert [n["pitch"] for n in out] == [60, 62]


def test_output_is_monophonic():
    # Overlapping notes must resolve to a single sounding note at a time.
    notes = [
        {"start": 0.0, "end": 1.0, "pitch": 48, "amplitude": 1.0},  # low, held
        {"start": 0.4, "end": 0.9, "pitch": 72, "amplitude": 1.0},  # high
    ]
    out = reduce_to_melody(notes)
    for a, b in zip(out, out[1:]):
        assert a["end"] <= b["start"] + 1e-9


def test_default_preserves_octaves():
    # By default we must NOT flatten legitimate octave leaps (a phrase up an octave).
    notes = [
        {"start": 0.0, "end": 0.5, "pitch": 60, "amplitude": 1.0},  # C4
        {"start": 0.5, "end": 1.0, "pitch": 72, "amplitude": 1.0},  # C5 (real leap)
    ]
    out = reduce_to_melody(notes)
    assert sorted(n["pitch"] for n in out) == [60, 72]


def test_collapse_opt_in_folds_octave_spike():
    # With collapse=True, octave outliers fold toward the center (pitch class kept).
    notes = [
        {"start": 0.0, "end": 0.5, "pitch": 60, "amplitude": 1.0},  # C4
        {"start": 0.5, "end": 1.0, "pitch": 84, "amplitude": 1.0},  # C6 spike
        {"start": 1.0, "end": 1.5, "pitch": 62, "amplitude": 1.0},  # D4
        {"start": 1.5, "end": 2.0, "pitch": 64, "amplitude": 1.0},  # E4
    ]
    out = reduce_to_melody(notes, collapse=True)
    pitches = [n["pitch"] for n in out]
    assert max(pitches) - min(pitches) <= 12  # within an octave
    assert all(p % 12 in {0, 2, 4} for p in pitches)  # pitch classes (colors) preserved


def test_merges_fragmented_repeats():
    notes = [
        {"start": 0.0, "end": 0.5, "pitch": 67, "amplitude": 1.0},
        {"start": 0.52, "end": 1.0, "pitch": 67, "amplitude": 1.0},  # same pitch, ~20ms gap
    ]
    out = reduce_to_melody(notes)
    assert len(out) == 1
    assert out[0]["end"] - out[0]["start"] > 0.9


def test_no_overlaps_in_output():
    notes = [
        {"start": 0.0, "end": 0.8, "pitch": 60, "amplitude": 1.0},
        {"start": 0.2, "end": 0.6, "pitch": 64, "amplitude": 1.0},
        {"start": 0.5, "end": 1.2, "pitch": 67, "amplitude": 1.0},
    ]
    out = reduce_to_melody(notes)
    for a, b in zip(out, out[1:]):
        assert a["end"] <= b["start"] + 1e-9

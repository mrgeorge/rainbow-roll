from app.colors import ACCIDENTAL_COLOR, color_for_pitch_class, note_name, octave
from app.quantize import quantize_notes, snap_to_key, transpose_to_white_key


def test_onsets_snap_to_grid():
    # At 120 BPM, 1 beat = 0.5s. Slightly-off onsets should snap to the eighth grid.
    notes = [
        {"start": 0.02, "end": 0.48, "pitch": 60, "amplitude": 1.0},   # ~beat 0
        {"start": 0.51, "end": 0.99, "pitch": 62, "amplitude": 1.0},   # ~beat 1
    ]
    out = quantize_notes(notes, tempo=120.0, grid=0.5)
    assert out[0]["startBeat"] == 0.0
    assert out[1]["startBeat"] == 1.0
    assert all(n["durationBeats"] >= 0.5 for n in out)


def test_no_overlap_after_snap():
    notes = [
        {"start": 0.0, "end": 0.30, "pitch": 60, "amplitude": 1.0},
        {"start": 0.10, "end": 0.40, "pitch": 64, "amplitude": 1.0},
    ]
    out = quantize_notes(notes, tempo=120.0)
    for a, b in zip(out, out[1:]):
        assert a["startBeat"] + a["durationBeats"] <= b["startBeat"] + 1e-9


def test_zero_tempo_falls_back():
    notes = [{"start": 0.0, "end": 0.5, "pitch": 60, "amplitude": 1.0}]
    out = quantize_notes(notes, tempo=0.0)
    assert out[0]["durationBeats"] >= 0.5


def test_snap_to_key_moves_out_of_key_notes():
    # G minor scale: G A Bb C D Eb F (no F#=66, no C#=61).
    notes = [
        {"pitch": 66},  # F# -> nearest in-key (F=65)
        {"pitch": 67},  # G, already in key -> unchanged
        {"pitch": 61},  # C# -> nearest in-key (C=60 or D=62)
    ]
    out = snap_to_key(notes, "G minor")
    g_minor = {7, 9, 10, 0, 2, 3, 5}
    assert all(n["pitch"] % 12 in g_minor for n in out)
    assert out[1]["pitch"] == 67  # in-key note untouched


def test_snap_to_key_unknown_key_is_noop():
    notes = [{"pitch": 61}]
    assert snap_to_key(notes, "")[0]["pitch"] == 61


def test_color_and_naming():
    assert color_for_pitch_class(0) == "#E53935"   # C red
    assert color_for_pitch_class(9) == "#8E24AA"   # A purple
    assert color_for_pitch_class(11) == "#9E9E9E"  # B gray
    assert color_for_pitch_class(1) == ACCIDENTAL_COLOR   # C# -> black
    assert color_for_pitch_class(6) == ACCIDENTAL_COLOR   # F# -> black
    assert note_name(60) == "C"
    assert octave(60) == 4                          # middle C


def test_transpose_minor_to_a_minor_all_white():
    # G minor (has Bb, Eb) -> A minor: diatonic notes become naturals (white keys).
    notes = [{"pitch": 67}, {"pitch": 70}, {"pitch": 63}]  # G, Bb, Eb in G minor
    out, new_key = transpose_to_white_key(notes, "G minor")
    assert new_key == "A minor"
    naturals = {0, 2, 4, 5, 7, 9, 11}
    assert all(n["pitch"] % 12 in naturals for n in out)
    assert out[0]["pitch"] == 69  # G(67) -> A(69), nearest shift is +2


def test_transpose_major_to_c_major():
    out, new_key = transpose_to_white_key([{"pitch": 62}], "D major")  # D major
    assert new_key == "C major"
    assert out[0]["pitch"] == 60  # D(62) -> C(60), shift -2

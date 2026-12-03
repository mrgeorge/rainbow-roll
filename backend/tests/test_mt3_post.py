from app.mt3_post import (
    extract_melody,
    melody_from_tracks,
    predominant_melody,
    rank_tracks,
)


def _note(start, end, pitch, amp=0.8, track="?", drum=False):
    return {"start": start, "end": end, "pitch": pitch, "amplitude": amp,
            "track": track, "is_drum": drum}


def test_rank_prefers_sustained_in_band_track_over_brief_flourish():
    # A short 2-note flourish must NOT beat a track that plays the whole piece in range.
    lead = [_note(i * 0.5, i * 0.5 + 0.45, 67, track="Strings") for i in range(8)]  # 0..4s, G4
    flourish = [_note(0.0, 0.2, 79, track="Brass"), _note(0.3, 0.5, 81, track="Brass")]
    ranked = rank_tracks(lead + flourish)
    assert ranked[0]["name"] == "Strings"


def test_rank_drops_drums():
    notes = [_note(0, 1, 67, track="Strings")] + [_note(0, 0.1, 38, track="Drums", drum=True)]
    names = [r["name"] for r in rank_tracks(notes)]
    assert "Drums" not in names


def test_predominant_is_monophonic_and_follows_loudest():
    # Quiet high harmony over a loud lead -> the lead (louder) wins, output monophonic.
    notes = [
        _note(0.0, 1.0, 72, amp=0.2),  # soft high harmony, held
        _note(0.0, 1.0, 60, amp=1.0),  # loud lead, held
    ]
    line = predominant_melody(notes, min_note_sec=0.05)
    assert {n["pitch"] for n in line} == {60}
    for a, b in zip(line, line[1:]):
        assert a["end"] <= b["start"] + 1e-9


def test_extract_melody_predominant_default():
    notes = [_note(0.0, 0.5, 64, amp=1.0), _note(0.5, 1.0, 65, amp=1.0)]
    line = extract_melody(notes, "predominant", min_note_sec=0.05)
    assert [n["pitch"] for n in line] == [64, 65]


def test_melody_from_tracks_picks_lead_then_extracts():
    strings = [_note(i * 0.5, i * 0.5 + 0.45, 67, amp=1.0, track="Strings") for i in range(8)]
    bass = [_note(i * 0.5, i * 0.5 + 0.45, 36, amp=1.0, track="Bass") for i in range(8)]
    line = melody_from_tracks(strings + bass)
    assert line  # non-empty
    assert all(50 <= n["pitch"] <= 84 for n in line)  # came from the in-band lead, not bass


def test_track_override_by_name():
    a = [_note(i * 0.5, i * 0.5 + 0.45, 67, track="Strings") for i in range(8)]
    b = [_note(i * 0.5, i * 0.5 + 0.45, 60, track="Guitar (clean)") for i in range(8)]
    line = melody_from_tracks(a + b, track="guitar")
    assert {n["pitch"] for n in line} == {60}

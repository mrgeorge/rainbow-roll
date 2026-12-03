"""Audio → raw note events via Spotify's basic-pitch (ONNX backend on macOS)."""

from __future__ import annotations

# Constrain the model to where a singable/playable melody actually lives. The big win
# is the frequency band: it stops basic-pitch from emitting sub-bass rumble and bass
# notes (the stray A0/C#1 "junk" notes) so the melody reducer has clean candidates.
# Keep detection thresholds at the library defaults so we don't *drop* real melody
# notes — band-limiting alone removes the junk without thinning the tune.
#   - minimum_frequency 130 Hz ≈ C3, maximum_frequency 1300 Hz ≈ E6.
MELODY_PARAMS = dict(
    onset_threshold=0.5,
    frame_threshold=0.3,
    minimum_note_length=120,  # milliseconds
)
# Default melody band (~C3–E6). Callers can widen it — e.g. the bass stem lives lower.
MELODY_BAND = (130.0, 1300.0)
BASS_BAND = (40.0, 400.0)


def transcribe(
    wav_path: str,
    min_freq: float = MELODY_BAND[0],
    max_freq: float = MELODY_BAND[1],
) -> list[dict]:
    """Run basic-pitch and return raw notes as dicts {start, end, pitch, amplitude}.

    The frequency band keeps basic-pitch in the relevant register (the big lever for
    removing sub-bass junk). Heavy import is local so tests don't pay for it.
    """
    from basic_pitch.inference import predict  # noqa: PLC0415

    params = dict(MELODY_PARAMS, minimum_frequency=min_freq, maximum_frequency=max_freq)
    try:
        from basic_pitch import ICASSP_2022_MODEL_PATH  # noqa: PLC0415

        _, _, note_events = predict(
            wav_path, model_or_model_path=ICASSP_2022_MODEL_PATH, **params
        )
    except (ImportError, TypeError):
        # Older/newer signature: predict picks the default model itself.
        _, _, note_events = predict(wav_path, **params)

    notes: list[dict] = []
    for ev in note_events:
        # note_events tuples: (start_s, end_s, pitch_midi, amplitude, pitch_bends?)
        start, end, pitch, amplitude = ev[0], ev[1], int(ev[2]), float(ev[3])
        notes.append(
            {"start": float(start), "end": float(end), "pitch": pitch, "amplitude": amplitude}
        )
    notes.sort(key=lambda n: n["start"])
    return notes

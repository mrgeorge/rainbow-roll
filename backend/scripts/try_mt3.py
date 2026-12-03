"""One-off A/B harness: basic-pitch vs MT3 on the same audio.

Step 1 of the MT3 evaluation — does MT3 read a piece (e.g. Ode to Joy)
better than the current band-limited basic-pitch path? This does NOT touch the
live pipeline or pyproject.toml; MT3 is pulled in ephemerally via `uv run --with`.

Run it (from backend/):

    uv run --with "mt3-infer[torch]" --with pretty_midi \
        python scripts/try_mt3.py --query "Beethoven Ode to Joy piano"

Other inputs:
    --wav path/to/file.wav        # skip download, use a local file
    --url "https://youtu.be/..."  # YouTube/Spotify URL
    --mt3-model yourmt3           # default mt3_pytorch; also: mr_mt3
    --device cpu|mps|cuda         # default cpu (most reliable on a Mac)
    --skip-bp / --skip-mt3        # run only one engine

For each engine it writes, into .context/mt3_ab/ (gitignored):
    <engine>_raw.mid     full transcription (all notes / all MT3 tracks)
    <engine>_melody.wav  sine render of the v1 monophonic-melody path (A/B listen)
    <engine>_score.json  full product chain → Score JSON (loadable in the UI)
And for MT3 also:
    mt3_full.wav         sine render of the FULL polyphonic output (multi-track preview)
    + a per-instrument note breakdown printed to the console.

The melody .wav keeps TRUE pitch (reduce + quantize only) so you can judge
transcription accuracy against the original by ear. The _score.json additionally
runs snap-to-key + white-key transpose, exactly like the shipping product.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import wave
from pathlib import Path

import numpy as np

# Make `app.*` importable whether or not the project is installed in the env.
BACKEND = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))

from app.melody import reduce_to_melody  # noqa: E402
from app.quantize import (  # noqa: E402
    estimate_tempo_key,
    quantize_notes,
    snap_to_key,
    transpose_to_white_key,
)
from app.score import build_score  # noqa: E402

OUT_DIR = REPO_ROOT / ".context" / "mt3_ab"
SYNTH_SR = 22050


# ── audio / midi helpers ────────────────────────────────────────────────────
def load_audio_16k(wav_path: str) -> np.ndarray:
    """MT3 expects 16 kHz mono float32 in [-1, 1]."""
    import librosa  # noqa: PLC0415

    audio, _ = librosa.load(wav_path, sr=16000, mono=True)
    return audio.astype(np.float32)


def _start_dur(n: dict) -> tuple[float, float]:
    """Read seconds from either a raw ({start,end}) or quantized ({startSec,durSec}) note."""
    if "startSec" in n:
        return float(n["startSec"]), float(n["durSec"])
    return float(n["start"]), float(n["end"] - n["start"])


def synth_notes(notes: list[dict], path: Path, sr: int = SYNTH_SR) -> None:
    """Render notes to a 16-bit PCM wav with simple summed sines (polyphony-safe)."""
    if not notes:
        end = 0.5
    else:
        end = max(_start_dur(n)[0] + _start_dur(n)[1] for n in notes) + 0.3
    buf = np.zeros(int(end * sr) + 1, dtype=np.float64)

    for n in notes:
        start, dur = _start_dur(n)
        if dur <= 0:
            continue
        freq = 440.0 * 2.0 ** ((int(n["pitch"]) - 69) / 12.0)
        gain = 0.25 + 0.5 * float(n.get("amplitude", 0.8))
        i0 = int(start * sr)
        i1 = min(len(buf), i0 + int(dur * sr))
        if i1 <= i0:
            continue
        t = np.arange(i1 - i0) / sr
        wave_seg = np.sin(2 * np.pi * freq * t)
        # 5 ms attack / 20 ms release to kill clicks.
        env = np.ones_like(wave_seg)
        a = min(len(env), int(0.005 * sr))
        r = min(len(env), int(0.020 * sr))
        if a:
            env[:a] *= np.linspace(0, 1, a)
        if r:
            env[-r:] *= np.linspace(1, 0, r)
        buf[i0:i1] += gain * wave_seg * env

    peak = float(np.max(np.abs(buf))) or 1.0
    pcm = np.int16(np.clip(buf / peak * 0.9, -1, 1) * 32767)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def notes_from_midi_file(mid_path: Path) -> tuple[list[dict], list[dict]]:
    """Parse a saved .mid into flat notes + a per-instrument breakdown."""
    import pretty_midi  # noqa: PLC0415

    pm = pretty_midi.PrettyMIDI(str(mid_path))
    notes: list[dict] = []
    parts: list[dict] = []
    for inst in pm.instruments:
        name = inst.name or (
            "drums" if inst.is_drum else pretty_midi.program_to_instrument_name(inst.program)
        )
        inotes = [
            {
                "start": float(n.start),
                "end": float(n.end),
                "pitch": int(n.pitch),
                "amplitude": n.velocity / 127.0,
                "is_drum": bool(inst.is_drum),
                "track": name,
            }
            for n in inst.notes
        ]
        notes.extend(inotes)
        parts.append({"name": name, "program": inst.program, "n": len(inotes)})
    notes.sort(key=lambda n: n["start"])
    return notes, parts


def save_basic_pitch_midi(notes: list[dict], path: Path) -> None:
    import pretty_midi  # noqa: PLC0415

    pm = pretty_midi.PrettyMIDI()
    inst = pretty_midi.Instrument(program=0, name="basic-pitch")
    for n in notes:
        inst.notes.append(
            pretty_midi.Note(
                velocity=int(max(1, min(127, round(n.get("amplitude", 0.8) * 127)))),
                pitch=int(n["pitch"]),
                start=float(n["start"]),
                end=float(n["end"]),
            )
        )
    pm.instruments.append(inst)
    pm.write(str(path))


# ── shared downstream ───────────────────────────────────────────────────────
def to_melody_and_score(
    raw: list[dict], wav_path: str, title: str, out_prefix: str
) -> tuple[list[dict], dict]:
    """raw notes → (quantized true-pitch melody for listening, product Score dict)."""
    tempo, key = estimate_tempo_key(wav_path)
    melody = reduce_to_melody(raw)
    listen = quantize_notes([dict(n) for n in melody], tempo)  # true pitch, for the ear

    product = quantize_notes([dict(n) for n in melody], tempo)
    product = snap_to_key(product, key)
    product, new_key = transpose_to_white_key(product, key)
    score = build_score(
        product,
        score_id="".join(c for c in out_prefix if c.isalnum())[:12] or "abtest",
        title=title,
        tempo=tempo,
        key=new_key,
    )
    return listen, json.loads(score.model_dump_json())


def _safe(name: str) -> str:
    return "".join(c if c.isalnum() else "_" for c in name).strip("_").lower() or "track"


def score_from_line(line: list[dict], title: str, tempo: float, key: str) -> dict:
    """Quantize + snap + white-key transpose a monophonic line into a product Score."""
    product = quantize_notes([dict(n) for n in line], tempo)
    product = snap_to_key(product, key)
    product, new_key = transpose_to_white_key(product, key)
    score = build_score(product, score_id="mt3clean", title=title, tempo=tempo, key=new_key)
    return json.loads(score.model_dump_json())


def describe(label: str, raw: list[dict], melody: list[dict]) -> None:
    def span(ns: list[dict]) -> str:
        if not ns:
            return "—"
        lo = min(int(n["pitch"]) for n in ns)
        hi = max(int(n["pitch"]) for n in ns)
        return f"MIDI {lo}–{hi}"

    dur = 0.0
    if raw:
        dur = max(_start_dur(n)[0] + _start_dur(n)[1] for n in raw)
    print(
        f"  {label:<12} raw={len(raw):>4} notes  melody={len(melody):>3} notes  "
        f"range={span(raw):<14} dur={dur:5.1f}s"
    )


def patch_t5block_kwarg() -> None:
    """Work around an mt3-infer 0.1.3 bug: its bundled T5 fork calls the *stock*
    transformers T5Block with the plural kwarg `past_key_values=`, but stock
    T5Block.forward names it `past_key_value` (singular). Since the adapter runs
    generate(use_cache=False), the value is unused — only the name is rejected — so
    aliasing plural→singular is enough to unblock the forward pass.
    """
    import inspect  # noqa: PLC0415

    from transformers.models.t5 import modeling_t5  # noqa: PLC0415

    block = modeling_t5.T5Block
    if "past_key_values" in inspect.signature(block.forward).parameters:
        return  # this transformers already accepts the plural name
    orig = block.forward

    def forward(self, *args, **kwargs):
        if "past_key_values" in kwargs and "past_key_value" not in kwargs:
            kwargs["past_key_value"] = kwargs.pop("past_key_values")
        return orig(self, *args, **kwargs)

    block.forward = forward


# ── engines ─────────────────────────────────────────────────────────────────
def run_basic_pitch(wav_path: str, title: str) -> None:
    from app.transcribe import transcribe  # noqa: PLC0415

    print("\n[basic-pitch] transcribing…")
    raw = transcribe(wav_path)
    save_basic_pitch_midi(raw, OUT_DIR / "basicpitch_raw.mid")
    melody, score = to_melody_and_score(raw, wav_path, title, "bp")
    synth_notes(melody, OUT_DIR / "basicpitch_melody.wav")
    (OUT_DIR / "basicpitch_score.json").write_text(json.dumps(score, indent=2))
    describe("basic-pitch", raw, melody)


def run_mt3(
    wav_path: str, title: str, model: str, device: str,
    midi_path: str | None = None, track: str | None = None,
) -> None:
    raw_mid = OUT_DIR / "mt3_raw.mid"
    if midi_path:
        # Use an externally-produced MIDI (e.g. exported from the YourMT3+ HF Space):
        # https://huggingface.co/spaces/mimbres/YourMT3 — free GPU, no local deps.
        import shutil  # noqa: PLC0415

        print(f"\n[mt3:external] using provided MIDI: {midi_path}")
        shutil.copyfile(midi_path, raw_mid)
    else:
        import mt3_infer  # noqa: PLC0415

        patch_t5block_kwarg()  # work around mt3-infer 0.1.3 T5Block kwarg bug
        info = mt3_infer.list_models().get(model, {})
        print(f"\n[mt3:{model}] {info.get('description', '')}")
        print(f"[mt3:{model}] loading audio @16k + transcribing on {device} "
              "(first run downloads the checkpoint)…")
        audio = load_audio_16k(wav_path)
        midi = mt3_infer.transcribe(audio, model=model, sr=16000, device=device)
        midi.save(str(raw_mid))  # mido.MidiFile

    raw, parts = notes_from_midi_file(raw_mid)

    from app import mt3_post  # noqa: PLC0415

    synth_notes(raw, OUT_DIR / "mt3_full.wav")  # full polyphonic preview (incl. drums)

    # 1) rank pitched tracks by melodic salience + render each as its own stem so the
    #    desired track can be identified by ear ("which one is the tune?").
    ranked = mt3_post.rank_tracks(raw)
    print(f"[mt3:{model}] pitched tracks by melodic salience (best first):")
    for r in ranked:
        f = r["feats"]
        synth_notes(r["notes"], OUT_DIR / f"mt3_stem_{_safe(r['name'])}.wav")
        print(f"    {r['score']:.2f}  {r['name']:<22} n={f['n']:>4} med={f['med_pitch']:>3} "
              f"in_band={f['in_band']} poly={f['poly']} cov={f['cov']}")

    # 2) choose the lead track: explicit --mt3-track override, else top-ranked.
    chosen = None
    if track:
        chosen = next((r for r in ranked if track.lower() in r["name"].lower()), None)
    if chosen is None:
        chosen = ranked[0]
    print(f"[mt3:{model}] lead track → {chosen['name']} ({len(chosen['notes'])} notes)")

    # 3) emit melody variants on the chosen track for an ear A/B of the postprocessing.
    tempo, key = estimate_tempo_key(wav_path)
    variants = {
        "predom": mt3_post.extract_melody(chosen["notes"], "predominant"),
        "predom_clean": mt3_post.extract_melody(
            chosen["notes"], "predominant", smooth=2, collapse=True, min_note_sec=0.12),
        "skyline": mt3_post.extract_melody(chosen["notes"], "skyline"),  # reference
    }
    for name, line in variants.items():
        listen = quantize_notes([dict(n) for n in line], tempo)
        synth_notes(listen, OUT_DIR / f"mt3_mel_{name}.wav")
        print(f"    variant {name:<12} {len(line):>3} notes")
    (OUT_DIR / "mt3_score.json").write_text(
        json.dumps(score_from_line(variants["predom"], title, tempo, key), indent=2)
    )


# ── main ────────────────────────────────────────────────────────────────────
def resolve_input(args: argparse.Namespace) -> tuple[str, str]:
    if args.wav:
        return args.wav, Path(args.wav).stem
    from app.sources import resolve_audio  # noqa: PLC0415

    print(f"Resolving audio for: {args.query or args.url} …")
    return resolve_audio(query=args.query, url=args.url)


def main() -> None:
    ap = argparse.ArgumentParser(description="A/B: basic-pitch vs MT3")
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--wav", help="local wav file (skip download)")
    src.add_argument("--query", help="song title -> yt-dlp search")
    src.add_argument("--url", help="YouTube/Spotify URL")
    ap.add_argument("--mt3-model", default="mt3_pytorch",
                    choices=["mt3_pytorch", "yourmt3", "mr_mt3"])
    ap.add_argument("--mt3-midi",
                    help="render this .mid as the MT3 result (e.g. from the HF Space) "
                         "instead of running mt3_infer locally")
    ap.add_argument("--mt3-track",
                    help="build the MT3 melody from only the instrument track whose name "
                         "contains this (e.g. 'strings'); default collapses all pitched tracks")
    ap.add_argument("--device", default="cpu", help="cpu|mps|cuda (default cpu)")
    ap.add_argument("--skip-bp", action="store_true")
    ap.add_argument("--skip-mt3", action="store_true")
    args = ap.parse_args()

    if not (args.wav or args.query or args.url):
        args.query = "Beethoven Ode to Joy piano"

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    wav_path, title = resolve_input(args)
    print(f"Source: {wav_path}\nTitle:  {title}")

    print("\n" + "=" * 64 + "\nA/B transcription summary\n" + "=" * 64)
    if not args.skip_bp:
        run_basic_pitch(wav_path, title)
    if not args.skip_mt3:
        run_mt3(wav_path, title, args.mt3_model, args.device, args.mt3_midi, args.mt3_track)

    print("\nArtifacts in:", OUT_DIR)
    print("Compare melodies (current vs MT3 postprocessing variants):")
    print("  afplay", OUT_DIR / "basicpitch_melody.wav")
    print("  afplay", OUT_DIR / "mt3_mel_clean.wav    # also mt3_mel_skyline.wav / mt3_mel_predom.wav")
    print("Audition MT3 instrument stems to pick the lead track by ear:")
    print(f"  for f in {OUT_DIR}/mt3_stem_*.wav; do echo $f; afplay $f; done")
    print("Full arrangement:  afplay", OUT_DIR / "mt3_full.wav")


if __name__ == "__main__":
    main()

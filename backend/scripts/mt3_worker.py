"""Standalone YourMT3 inference worker — runs in an isolated, pinned env; emits MIDI.

Invoked by app/mt3_engine.py via `uv run --with …` because YourMT3's deps
(transformers==4.41.2, pytorch-lightning, numpy==1.26.4, …) conflict with the main
backend (basic-pitch/onnx + Demucs torch). Deliberately imports NOTHING from `app` so
those deps stay quarantined here. Reads a wav, writes a multi-track .mid.

    uv run --with "mt3-infer[torch]" --with "transformers==4.41.2" … \
        python scripts/mt3_worker.py --in in.wav --out out.mid --model yourmt3
"""

from __future__ import annotations

import argparse


def patch_t5block_kwarg() -> None:
    """Work around an mt3-infer 0.1.3 bug (mr_mt3 path): its bundled T5 fork calls stock
    T5Block with the plural kwarg `past_key_values=` (stock names it singular). Harmless
    for yourmt3, which uses its own T5 fork. See app/mt3_post + project memory.
    """
    import inspect

    from transformers.models.t5 import modeling_t5

    block = modeling_t5.T5Block
    if "past_key_values" in inspect.signature(block.forward).parameters:
        return
    orig = block.forward

    def forward(self, *args, **kwargs):
        if "past_key_values" in kwargs and "past_key_value" not in kwargs:
            kwargs["past_key_value"] = kwargs.pop("past_key_values")
        return orig(self, *args, **kwargs)

    block.forward = forward


def main() -> None:
    ap = argparse.ArgumentParser(description="YourMT3 inference → MIDI")
    ap.add_argument("--in", dest="inp", required=True, help="input wav")
    ap.add_argument("--out", dest="out", required=True, help="output .mid")
    ap.add_argument("--model", default="yourmt3", help="yourmt3 | mr_mt3")
    ap.add_argument("--device", default="cpu", help="cpu | cuda")
    args = ap.parse_args()

    import librosa
    import mt3_infer

    patch_t5block_kwarg()
    audio, _ = librosa.load(args.inp, sr=16000, mono=True)
    midi = mt3_infer.transcribe(audio.astype("float32"), model=args.model, sr=16000, device=args.device)
    midi.save(args.out)  # mido.MidiFile
    print(f"WROTE {args.out}")


if __name__ == "__main__":
    main()

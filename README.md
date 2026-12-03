# Rainbow Roll

Turn a song into **color-coded beginner piano**: a rainbow piano roll where each note becomes a
colored block on a timeline, color by pitch (middle C = red), length by duration. v1 plays **one note at a time, both hands together**.

Give it a **song title**, a **YouTube URL**, or **record whatever is playing through your sound card**
(e.g. Spotify) — it extracts the lead melody and renders it as colored blocks you can play, slow down,
and print.

| Note | C | D | E | F | G | A | B |
|------|---|---|---|---|---|---|---|
| Color| 🔴 Red | 🟠 Orange | 🟡 Yellow | 🟢 Green | 🔵 Blue | 🟣 Purple | ⚪ Gray |

## How it works

```
input ─┬─ song title / YouTube / Spotify URL ── yt-dlp ──┐
       └─ record sound card (AudioTee tap) ──────────────┤
                                                          ▼
   [optional Demucs vocal isolation] → basic-pitch transcribe →
   reduce to monophonic melody → quantize to a beat grid →
   pitch-class → color → Score JSON → SVG blocks + Tone.js playback
```

Recording captures your Mac's system audio output directly (what you'd hear through your speakers), not a
microphone, so it's clean even in a noisy room. Audio stays on your machine.

## Prerequisites

- **macOS 14.2+** (for the Core Audio tap used by recording)
- [`uv`](https://docs.astral.sh/uv/), Node 18+, and a Swift toolchain (Xcode Command Line Tools)
- `ffmpeg`, `yt-dlp`, and `deno` on PATH: `brew install ffmpeg yt-dlp deno`
  (`deno` runs yt-dlp's JS challenge solver — YouTube now requires it, otherwise the
  title/YouTube path fails with "This video is not available")

## Setup

```bash
# 1. Backend (Python 3.11 pinned via uv)
cd backend
uv sync                      # add --extra separate for the Demucs vocal-isolation toggle

# 2. Build the AudioTee capture helper (system-audio recording)
cd vendor/audiotee && swift build -c release && cd ../..

# 3. Frontend
cd ../frontend && npm install
```

The **first** time you record, macOS asks your terminal for audio-recording permission — grant it.

## Run

```bash
./dev.sh           # starts backend (:8000) + frontend (:5173)
```

Then open <http://localhost:5173>. Or run the two processes yourself:

```bash
cd backend  && uv run uvicorn app.main:app --reload --port 8000
cd frontend && npm run dev
```

## Using it

- **Song title / YouTube** — type a title or paste a link, hit Generate. No setup, faster than realtime.
- **Record what's playing** — start the song in Spotify, then either click **Record (manual)** … **Stop**,
  or set a number of seconds and click **Record N s**. Works for any app's audio.
- **Track picker (Demucs)** — generation always starts on the **Full mix** (fast). In the results view, a
  **Track** dropdown re-renders the score from an isolated source — *Vocals* (usually the tune you'd hum),
  *Bass*, *Guitar*, *Piano*, or *Other* — using the 6-stem Demucs model (`htdemucs_6s`; needs
  `uv sync --extra separate`). The first switch separates the song (slow — ~1 min, plus a one-time ~53 MB
  model download); it's then **content-cached**, so switching to other tracks is fast. Vocals/bass separate
  cleanest; guitar/piano are more hit-or-miss. (The Ode to Joy example is synth-only, so it has no picker.)
- Press **Play** to hear the synth melody, drag **Tempo** to practice slowly, **Print / PDF** to save a
  sheet.

> Transcription is automatic and imperfect on dense recordings (~70–80%). Success = a recognizable
> melody, not a perfect score. Cleaner sources (solo instrument, isolated vocals) transcribe best.

## Tests

```bash
cd backend && uv run pytest        # melody-reduction + quantization (no audio needed)
```

## Layout

```
backend/
  app/
    capture.py    AudioTee system-audio recording (record_for / start+stop)
    sources.py    yt-dlp resolve (title/YouTube/Spotify-oEmbed) → wav
    transcribe.py basic-pitch → raw notes
    melody.py     reduce to one note at a time
    quantize.py   tempo/key estimate + snap to beat grid
    score.py      pitch-class→color, build Score JSON
    pipeline.py   wav → Score orchestration
    main.py       FastAPI endpoints
  vendor/audiotee Core Audio tap CLI (built from source)
frontend/
  src/
    InputBar.tsx  title | YouTube | record tabs
    Score.tsx     SVG color-block renderer (two hand lanes + playhead)
    playback.ts   Tone.js scheduling + tempo
    App.tsx        layout, controls, legend, print
```

## Roadmap (out of scope for v1)

Separate left/right-hand parts and chords, manual note correction, async progress for long downloads.

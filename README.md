# Rainbow Roll

Turn a song into **color-coded beginner piano**: a rainbow piano roll where each note becomes a
colored block on a timeline, color by pitch (middle C = red), length by duration. v1 plays **one note
at a time, both hands together**.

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

## Setup

You need **macOS 14.2+** (for system-audio recording), [Homebrew](https://brew.sh), and Xcode Command
Line Tools (`xcode-select --install`). Then:

```bash
make setup
```

That installs everything, skipping what you already have:

- `uv`, Node, `ffmpeg` and `deno` via Homebrew (`deno` runs yt-dlp's YouTube challenge solver; without
  it, downloads fail with "This video is not available")
- the Python backend with all extras, including Demucs and PyTorch for the track picker (Python 3.11 is
  managed by uv)
- the frontend's npm packages
- [AudioTee](https://github.com/makeusabrew/audiotee), the system-audio capture tool, built from source
  at a pinned commit

On Linux, recording is skipped; song-title and YouTube input still work.

The **first** time you record, macOS asks your terminal for audio-recording permission — grant it.

## Run

```bash
make dev           # starts backend (:8000) + frontend (:5173)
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
  *Bass*, *Guitar*, *Piano*, or *Other* — using the 6-stem Demucs model (`htdemucs_6s`). The first switch separates the song (slow — ~1 min, plus a one-time ~53 MB
  model download); it's then **content-cached**, so switching to other tracks is fast. Vocals/bass separate
  cleanest; guitar/piano are more hit-or-miss. (The Ode to Joy example is synth-only, so it has no picker.)
- Press **Play** to hear the synth melody, drag **Tempo** to practice slowly, **Print / PDF** to save a
  sheet.

> Transcription is automatic and imperfect on dense recordings (~70–80%). Success = a recognizable
> melody, not a perfect score. Cleaner sources (solo instrument, isolated vocals) transcribe best.

## Tests

```bash
make test          # backend unit tests (no audio needed) + frontend typecheck, build and lint
```

## Layout

```
Makefile          setup / dev / test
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

## License

[MIT](LICENSE). The bundled example is Beethoven's "Ode to Joy" (public domain).

### Third-party software

Rainbow Roll doesn't bundle any of these; `make setup` installs them from their own sources.

| Project | Used for | License |
|---|---|---|
| [basic-pitch](https://github.com/spotify/basic-pitch) | Audio → notes transcription | Apache-2.0 |
| [Demucs](https://github.com/facebookresearch/demucs) | Track picker (source separation) | MIT |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Song title / YouTube input | Unlicense |
| [AudioTee](https://github.com/makeusabrew/audiotee) | macOS system-audio recording | MIT |
| [librosa](https://github.com/librosa/librosa) | Tempo and key estimation | ISC |
| [FastAPI](https://github.com/fastapi/fastapi) | Backend API | MIT |
| [React](https://github.com/facebook/react), [Tone.js](https://github.com/Tonejs/Tone.js) | UI and playback | MIT |
| [mt3-infer](https://pypi.org/project/mt3-infer/), [YourMT3](https://github.com/mimbres/YourMT3) | Optional MT3 engine | MIT, GPL-3.0 |

The optional MT3 engine downloads YourMT3 (GPL-3.0) on first use and runs it in a separate process;
none of its code is included in this repository.

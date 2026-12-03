# Rainbow Roll

[![Rainbow Roll showing "Ode to Joy" as a row of colored note blocks, with YouTube, audio file and microphone inputs above](docs/screenshot.png)](https://rainbow-roll.mattneligeorge.com)

Turn a song into **color-coded beginner piano**: a rainbow piano roll where each note becomes a
colored block on a timeline, color by pitch (middle C = red), length by duration. v1 plays **one note
at a time, both hands together**.

Give it a **song title**, a **YouTube URL**, an **audio file**, a **microphone recording**, or **record
whatever is playing through your sound card** (e.g. Spotify) — it extracts the lead melody and renders it
as colored blocks you can play, slow down, and print.

Audio files and microphone recordings are transcribed **entirely in your browser** (the same basic-pitch
model, via TensorFlow.js), so there's also a [web-only build](#web-only-build) that needs no backend and
never uploads any audio.

| Note | C | D | E | F | G | A | B |
|------|---|---|---|---|---|---|---|
| Color| 🔴 Red | 🟠 Orange | 🟡 Yellow | 🟢 Green | 🔵 Blue | 🟣 Purple | ⚪ Gray |

## How it works

```
input ─┬─ song title / YouTube / Spotify URL ── yt-dlp ──┐
       └─ record sound card (AudioTee tap) ──────────────┤   Python backend
                                                          ▼
   [optional Demucs vocal isolation] → basic-pitch transcribe →
   reduce to monophonic melody → quantize to a beat grid →
   pitch-class → color → Score JSON → SVG blocks + Tone.js playback
                                                          ▲
   file / mic / YouTube ── decode + basic-pitch (TF.js) ──┘   in the browser
```

The browser engine (`frontend/src/engine/`) is a TypeScript port of the backend's melody, quantize
and score steps; a parity test feeds both the same transcription and checks they produce the same
score. Tempo and key are estimated differently: the backend analyses the audio with librosa, while
the browser works from the model's own onset and note output.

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
- **Audio file** — pick an MP3/WAV/M4A/OGG; it's transcribed in the browser (a 3-minute song takes a few
  seconds once the ~0.7 MB engine and model have loaded). Nothing is uploaded.
- **Microphone** — record from your mic (hold it near a speaker, or play or hum the tune), up to 5
  minutes; transcribed in the browser.
- **Record what's playing** — start the song in Spotify, then either click **Record (manual)** … **Stop**,
  or set a number of seconds and click **Record N s**. Works for any app's audio.
- **Track picker (Demucs)** — generation always starts on the **Full mix** (fast). In the results view, a
  **Track** dropdown re-renders the score from an isolated source — *Vocals* (usually the tune you'd hum),
  *Bass*, *Guitar*, *Piano*, or *Other* — using the 6-stem Demucs model (`htdemucs_6s`). The first
  switch separates the song (slow — ~1 min, plus a one-time ~53 MB model download); it's then **content-cached**, so switching to other tracks is fast. Vocals/bass separate
  cleanest; guitar/piano are more hit-or-miss. (The Ode to Joy example has no recording, so it has no picker.)
- Press **Play** to hear the melody on piano (or the original recording), **Sound on/off** to silence it
  and play along while the playhead moves, drag **Tempo** to practice slowly, **Print / PDF** to save a
  sheet.

> Transcription is automatic and imperfect on dense recordings (~70–80%). Success = a recognizable
> melody, not a perfect score. Cleaner sources (solo instrument, isolated vocals) transcribe best.

## Tests

```bash
make test          # backend + frontend unit tests (no audio needed), Python↔TS parity, typecheck, build, lint
```

If you change the melody/quantize logic on either side, regenerate the parity fixture:

```bash
cd backend && uv run python scripts/make_parity_fixture.py
```

## Web-only build

```bash
cd frontend && npm run build:web    # → frontend/dist/, plain static files
```

This build shows only what runs in the browser (audio files, the microphone and the examples), so it
can be hosted on any static host with no server. It also adds a **YouTube** input in place of the
backend's downloader: paste a link and the video plays in an embedded `youtube-nocookie.com` player
while the page records this tab's audio (Chrome and Edge on desktop ask you to share the tab). No
API key is needed; typing words instead of a link opens a YouTube search in a new tab. The Worker's
`GET /api/youtube` looks up the video's title through YouTube's oEmbed endpoint. The page is ~125 KB gzipped; the transcription engine (TensorFlow.js,
~260 KB) and model (~440 KB) load on first use.

The hosted demo runs on Cloudflare Workers (`frontend/wrangler.jsonc`). Its security headers
(`frontend/public/_headers`) keep the page from loading code or sending requests anywhere except its
own site and Cloudflare Web Analytics' cookie-free visit counter; the only frames allowed are YouTube's
no-cookie embeds. Audio and notes are never sent anywhere.

The demo does log usage metadata so we can see what people try: for each transcription, the input
type (file, YouTube, microphone or example), its name (file name or video title, plus the video ID),
type, size and length, whether it worked (and the error if not), the note count, tempo and key,
and how long it took. `frontend/src/telemetry.ts` sends it to `POST /api/event`, and
`frontend/worker/` validates it and writes it to a Workers Analytics Engine dataset,
`rainbow_roll_events`, which keeps three months of data. The local app logs nothing. To read the log
(the API token needs the *Account Analytics: Read* permission):

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  --data "SELECT timestamp, blob1 AS source, blob2 AS name, blob7 AS video, blob4 AS outcome,
          blob5 AS error, double2 AS seconds, double3 AS notes FROM rainbow_roll_events
          ORDER BY timestamp DESC LIMIT 50 FORMAT JSONEachRow"
```

Column order is defined in `frontend/worker/event.ts`.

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
    InputBar.tsx  title | YouTube | audio file | record tabs
    Score.tsx     SVG color-block renderer (two hand lanes + playhead)
    playback.ts   Tone.js scheduling + tempo
    App.tsx        layout, controls, legend, print
    engine/       in-browser pipeline: transcribe (basic-pitch JS), melody, quantize, score
    telemetry.ts  hosted demo's usage log (metadata only)
    YouTubePane.tsx, youtube.ts   web build's YouTube input (embed + record this tab)
    useRecorder.ts, engine/recorder.ts   tab / microphone recording → WAV
  worker/         hosted demo's Worker: POST /api/event → Analytics Engine, GET /api/youtube → title
```

## Roadmap (out of scope for v1)

Separate left/right-hand parts and chords, manual note correction, async progress for long downloads.

## License

[MIT](LICENSE). The bundled examples are public domain: "Twinkle, Twinkle, Little Star", Beethoven's "Ode to Joy", and
the opening of Gilbert & Sullivan's "I am the very model of a modern Major-General" (notes from the
[Gilbert and Sullivan Archive](https://gsarchive.net/pirates/web_op/pirates13.html)'s MIDI file).

### Third-party software

Rainbow Roll doesn't bundle any of these; `make setup` installs them from their own sources.

| Project | Used for | License |
|---|---|---|
| [basic-pitch](https://github.com/spotify/basic-pitch) | Audio → notes transcription (Python and JS) | Apache-2.0 |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) | Runs basic-pitch in the browser | Apache-2.0 |
| [Demucs](https://github.com/facebookresearch/demucs) | Track picker (source separation) | MIT |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Song title / YouTube input | Unlicense |
| [AudioTee](https://github.com/makeusabrew/audiotee) | macOS system-audio recording | MIT |
| [librosa](https://github.com/librosa/librosa) | Tempo and key estimation | ISC |
| [FastAPI](https://github.com/fastapi/fastapi) | Backend API | MIT |
| [React](https://github.com/facebook/react), [Tone.js](https://github.com/Tonejs/Tone.js) | UI and playback | MIT |
| [mt3-infer](https://pypi.org/project/mt3-infer/), [YourMT3](https://github.com/mimbres/YourMT3) | Optional MT3 engine | MIT, GPL-3.0 |

The optional MT3 engine downloads YourMT3 (GPL-3.0) on first use and runs it in a separate process;
none of its code is included in this repository.

The piano sound uses samples from the [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3)
by Alexander Holm ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), trimmed and included in
`frontend/public/piano/`.

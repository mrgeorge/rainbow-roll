"""FastAPI app: input (song title / URL / system-audio recording) → Score JSON."""

from __future__ import annotations

import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from . import capture
from .models import RecordRequest, Score, TranscribeRequest
from .pipeline import ARTIFACT_DIR, wav_to_score
from .sources import resolve_audio

app = FastAPI(title="Rainbow Roll")

# Dev convenience: Vite proxies /api, but allow direct cross-origin calls too.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/transcribe", response_model=Score)
def transcribe_endpoint(req: TranscribeRequest) -> Score:
    """Resolve a song title / YouTube / Spotify URL via yt-dlp, then transcribe."""
    if not req.query and not req.url:
        raise HTTPException(400, "Provide a 'query' (song title) or a 'url'.")
    try:
        wav_path, title = resolve_audio(query=req.query, url=req.url)
        return wav_to_score(wav_path, title=title, stem=req.stem, engine=req.engine)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, str(e)) from e


@app.post("/record", response_model=Score)
def record_fixed(req: RecordRequest) -> Score:
    """Fixed-duration capture of whatever is playing through the sound card."""
    if not req.seconds or req.seconds <= 0:
        raise HTTPException(400, "Provide a positive 'seconds' for fixed-duration capture.")
    try:
        wav_path = capture.record_for(req.seconds)
        return wav_to_score(wav_path, title="Recording", stem=req.stem, engine=req.engine)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, str(e)) from e


@app.post("/record/start")
def record_start() -> dict:
    """Begin a manual capture; returns a recordId to pass to /record/stop."""
    try:
        return {"recordId": capture.start()}
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, str(e)) from e


@app.post("/record/stop", response_model=Score)
def record_stop(body: dict) -> Score:
    """Finish a manual capture and transcribe it."""
    record_id = body.get("recordId")
    if not record_id:
        raise HTTPException(400, "Provide 'recordId' from /record/start.")
    try:
        wav_path = capture.stop(record_id)
    except KeyError as e:
        raise HTTPException(404, str(e)) from e
    try:
        return wav_to_score(
            wav_path, title="Recording",
            stem=body.get("stem", "mix"), engine=body.get("engine", "basic-pitch"),
        )
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, str(e)) from e


@app.post("/score/{score_id}/restem", response_model=Score)
def restem(score_id: str, body: dict) -> Score:
    """Re-transcribe a score's saved source audio with a different stem.

    Lets the UI switch tracks after generating without re-downloading/recording —
    separation is content-cached, so only the first stem pays the separation cost.
    """
    if not score_id.isalnum():
        raise HTTPException(400, "Invalid score id.")
    src = os.path.join(ARTIFACT_DIR, f"{score_id}.wav")
    if not os.path.exists(src):
        raise HTTPException(404, "Source audio not found for this score.")
    try:
        return wav_to_score(
            src, title=body.get("title", "Track"),
            stem=body.get("stem", "mix"), engine=body.get("engine", "basic-pitch"),
        )
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, str(e)) from e


@app.get("/score/{score_id}.wav")
def get_audio(score_id: str) -> FileResponse:
    return _artifact(score_id, "wav", "audio/wav")


def _artifact(score_id: str, ext: str, media_type: str) -> FileResponse:
    # Guard against path traversal via score_id.
    if not score_id.isalnum():
        raise HTTPException(400, "Invalid score id.")
    path = os.path.join(ARTIFACT_DIR, f"{score_id}.{ext}")
    if not os.path.exists(path):
        raise HTTPException(404, "Artifact not found.")
    return FileResponse(path, media_type=media_type, filename=f"{score_id}.{ext}")

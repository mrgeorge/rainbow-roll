"""Record system audio (e.g. Spotify) via the AudioTee Core Audio process tap.

AudioTee writes raw little-endian PCM to stdout and logs to stderr. When a target
`--sample-rate` is given it emits 16-bit signed-int mono samples (no rerouting
needed: it taps the system output mix directly).

Two entry points share one recorder:
  - record_for(seconds): fixed-duration blocking capture.
  - start() / stop(record_id): manual capture controlled from the UI.
"""

from __future__ import annotations

import os
import subprocess
import tempfile
import threading
import time
import uuid
import wave

SAMPLE_RATE = 22050
CAPTURE_DIR = os.path.join(tempfile.gettempdir(), "rainbowroll_captures")

_DEFAULT_BIN = os.path.join(
    os.path.dirname(__file__), "..", "vendor", "audiotee", ".build", "release", "audiotee"
)


def audiotee_bin() -> str:
    path = os.environ.get("AUDIOTEE_BIN") or _DEFAULT_BIN
    path = os.path.abspath(path)
    if not os.path.exists(path):
        raise RuntimeError(
            f"audiotee binary not found at {path}. Build it: "
            "cd backend/vendor/audiotee && swift build -c release"
        )
    return path


def _spawn() -> subprocess.Popen:
    cmd = [audiotee_bin(), "--sample-rate", str(SAMPLE_RATE)]
    return subprocess.Popen(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0
    )


def _write_wav(path: str, pcm: bytes) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)  # 16-bit signed int
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm)


def record_for(seconds: float) -> str:
    """Capture system audio for `seconds`; return the path to a mono 22.05kHz wav."""
    proc = _spawn()
    chunks: list[bytes] = []
    deadline = time.monotonic() + seconds
    try:
        while time.monotonic() < deadline:
            data = proc.stdout.read(4096)
            if not data:
                break
            chunks.append(data)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()

    pcm = b"".join(chunks)
    if not pcm:
        raise RuntimeError(
            "No audio captured. Grant audio-recording permission to your terminal and "
            "make sure something is playing."
        )
    path = os.path.join(CAPTURE_DIR, f"{uuid.uuid4().hex[:12]}.wav")
    _write_wav(path, pcm)
    return path


class _Recorder:
    """A running manual capture: background thread draining audiotee's stdout."""

    def __init__(self) -> None:
        self.proc = _spawn()
        self._chunks: list[bytes] = []
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._drain, daemon=True)
        self._thread.start()

    def _drain(self) -> None:
        while not self._stop.is_set():
            data = self.proc.stdout.read(4096)
            if not data:
                break
            self._chunks.append(data)

    def finish(self) -> str:
        self._stop.set()
        self.proc.terminate()
        try:
            self.proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            self.proc.kill()
        self._thread.join(timeout=2)
        pcm = b"".join(self._chunks)
        if not pcm:
            raise RuntimeError(
                "No audio captured. Grant audio-recording permission and play something."
            )
        path = os.path.join(CAPTURE_DIR, f"{uuid.uuid4().hex[:12]}.wav")
        _write_wav(path, pcm)
        return path


_recorders: dict[str, _Recorder] = {}
_lock = threading.Lock()


def start() -> str:
    """Begin a manual capture; return a record_id to pass to stop()."""
    rec = _Recorder()
    rid = uuid.uuid4().hex[:12]
    with _lock:
        _recorders[rid] = rec
    return rid


def stop(record_id: str) -> str:
    """Finish a manual capture started with start(); return the wav path."""
    with _lock:
        rec = _recorders.pop(record_id, None)
    if rec is None:
        raise KeyError(f"No active recording with id {record_id}")
    return rec.finish()

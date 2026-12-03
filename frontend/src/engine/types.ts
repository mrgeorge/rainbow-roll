// Intermediate note shapes for the in-browser engine (mirrors the backend's note dicts).

/** A transcribed note in seconds. */
export interface RawNote {
  start: number
  end: number
  pitch: number // MIDI
  amplitude: number
}

/** A note snapped to the beat grid. */
export interface QuantizedNote extends RawNote {
  startBeat: number
  durationBeats: number
  startSec: number
  durSec: number
}

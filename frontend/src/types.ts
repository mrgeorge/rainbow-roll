// Shared Score/Note contract — mirror of backend/app/models.py. Keep in sync.

export interface Note {
  midi: number
  name: string // letter name, e.g. "G"
  octave: number // scientific pitch octave (middle C = 4)
  pitchClass: number // 0..11 (C=0)
  color: string // hex color for the pitch class
  startBeat: number
  durationBeats: number
  startSec: number
  durSec: number
  measure: number // 1-based
}

export interface Score {
  id: string
  title: string
  tempo: number // BPM
  timeSignature: [number, number]
  key: string
  notes: Note[]
  audioUrl: string | null // original source audio for playback
}

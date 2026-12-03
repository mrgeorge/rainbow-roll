// Assemble quantized notes into the Score contract. Port of backend/app/score.py.

import { colorForPitchClass, noteName, octaveOf } from '../colors'
import type { Note, Score } from '../types'
import type { QuantizedNote } from './types'

const BEATS_PER_MEASURE = 4 // 4/4 assumed in v1

export function buildScore(
  notes: QuantizedNote[],
  opts: { id: string; title: string; tempo: number; key: string; audioUrl: string | null },
): Score {
  const built: Note[] = notes.map((n) => {
    const midi = Math.trunc(n.pitch)
    const pc = ((midi % 12) + 12) % 12
    return {
      midi,
      name: noteName(midi),
      octave: octaveOf(midi),
      pitchClass: pc,
      color: colorForPitchClass(pc),
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
      startSec: n.startSec,
      durSec: n.durSec,
      measure: Math.floor(n.startBeat / BEATS_PER_MEASURE) + 1,
    }
  })
  return {
    id: opts.id,
    title: opts.title,
    tempo: opts.tempo,
    timeSignature: [4, 4],
    key: opts.key,
    notes: built,
    audioUrl: opts.audioUrl,
  }
}

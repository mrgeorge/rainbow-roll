// Builds a preloaded example Score from a compact, sheet-music-like melody spec, so
// examples need no backend call and no audio (playback uses the synth).
//
// Each bar is a space-separated list of notes: "E4" (one beat) or "D4:1.5" (beats).
import type { Note, Score } from '../types'
import { ACCIDENTAL_COLOR, NATURAL_COLORS } from '../colors'

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const LETTER_TO_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

function parseMidi(token: string): number {
  const m = /^([A-G])(#?)(-?\d)$/.exec(token)
  if (!m) throw new Error(`Bad note "${token}" (expected e.g. "C4" or "F#3")`)
  const [, letter, sharp, oct] = m
  return (Number(oct) + 1) * 12 + LETTER_TO_PC[letter] + (sharp ? 1 : 0)
}

function colorFor(name: string): string {
  return NATURAL_COLORS.find((c) => c.note === name)?.color ?? ACCIDENTAL_COLOR
}

export function buildExample(opts: {
  id: string
  title: string
  tempo: number
  key: string
  beatsPerBar?: number
  bars: string[]
}): Score {
  const beatsPerBar = opts.beatsPerBar ?? 4
  const secPerBeat = 60 / opts.tempo
  const notes: Note[] = []
  let beat = 0
  for (const bar of opts.bars) {
    for (const token of bar.trim().split(/\s+/)) {
      const [pitch, dur] = token.split(':')
      const midi = parseMidi(pitch)
      const durationBeats = dur ? Number(dur) : 1
      const name = NOTE_NAMES[midi % 12]
      notes.push({
        midi,
        name,
        octave: Math.floor(midi / 12) - 1,
        pitchClass: midi % 12,
        color: colorFor(name),
        startBeat: beat,
        durationBeats,
        startSec: beat * secPerBeat,
        durSec: durationBeats * secPerBeat,
        measure: Math.floor(beat / beatsPerBar) + 1,
      })
      beat += durationBeats
    }
  }
  return {
    id: opts.id,
    title: opts.title,
    tempo: opts.tempo,
    timeSignature: [beatsPerBar, 4],
    key: opts.key,
    notes,
    audioUrl: null,
  }
}

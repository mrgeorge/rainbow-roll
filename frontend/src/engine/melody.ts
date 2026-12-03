// Reduce a polyphonic note list to a single monophonic melody line.
// Port of backend/app/melody.py (keep the two in sync; parity.test.ts checks them).

import type { RawNote } from './types'

// Notes shorter than this (seconds) are treated as transcription blips and dropped.
export const MIN_NOTE_SEC = 0.06

/**
 * Collapse overlapping notes into one sounding note at a time. The melody is the
 * *highest* pitch sounding: when a new note starts while another is held, the higher
 * pitch wins and the lower is truncated. The result has no overlapping notes.
 */
export function reduceToMelody(notes: RawNote[], minNoteSec = MIN_NOTE_SEC): RawNote[] {
  const clean = notes
    .filter((n) => n.end - n.start >= minNoteSec)
    .map((n) => ({ ...n }))
    .sort((a, b) => a.start - b.start || b.pitch - a.pitch)
  if (clean.length === 0) return []

  const result: RawNote[] = []
  for (const n of clean) {
    const prev = result[result.length - 1]
    if (!prev || n.start >= prev.end) {
      result.push({ ...n }) // no overlap
      continue
    }
    if (n.pitch > prev.pitch) {
      // New note is the melody now: truncate prev to end where this begins.
      prev.end = n.start
      if (prev.end - prev.start < minNoteSec) result.pop()
      result.push({ ...n })
    } else if (n.end > prev.end) {
      // Lower note (harmony/bass): keep only the slice that extends past prev.
      const tail = { ...n, start: prev.end }
      if (tail.end - tail.start >= minNoteSec) result.push(tail)
    }
  }

  // Enforce strictly non-overlapping, sorted by start.
  result.sort((a, b) => a.start - b.start)
  const cleaned: RawNote[] = []
  for (const n of result) {
    const last = cleaned[cleaned.length - 1]
    if (last && n.start < last.end) n.start = last.end
    if (n.end - n.start >= minNoteSec) cleaned.push(n)
  }
  return mergeRepeats(cleaned, minNoteSec)
}

/** Merge consecutive same-pitch notes separated by only a tiny gap. */
export function mergeRepeats(notes: RawNote[], minNoteSec: number, gap = 0.04): RawNote[] {
  const merged: RawNote[] = []
  for (const n of notes) {
    const last = merged[merged.length - 1]
    if (last && last.pitch === n.pitch && n.start - last.end < gap) last.end = n.end
    else merged.push({ ...n })
  }
  return merged.filter((m) => m.end - m.start >= minNoteSec)
}

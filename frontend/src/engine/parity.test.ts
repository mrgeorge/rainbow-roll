// The TS port must turn the same raw notes into the same Score as the Python pipeline.
// Fixture: backend/scripts/make_parity_fixture.py (re-run it after changing either side).
import { describe, expect, it } from 'vitest'
import fixture from './__fixtures__/parity.json'
import { reduceToMelody } from './melody'
import { quantizeNotes, snapToKey, transposeToWhiteKey } from './quantize'
import { buildScore } from './score'

describe('parity with the Python pipeline', () => {
  const melody = reduceToMelody(fixture.rawNotes)
  const snapped = snapToKey(quantizeNotes(melody, fixture.tempo), fixture.sourceKey)
  const [quantized, key] = transposeToWhiteKey(snapped, fixture.sourceKey)
  const score = buildScore(quantized, {
    id: 'parity',
    title: 'parity',
    tempo: fixture.tempo,
    key,
    audioUrl: null,
  })

  it('lands in the same key', () => {
    expect(key).toBe(fixture.key)
  })

  it('produces the same notes', () => {
    expect(score.notes).toHaveLength(fixture.notes.length)
    score.notes.forEach((note, i) => {
      const want = fixture.notes[i]
      for (const k of ['midi', 'name', 'octave', 'pitchClass', 'color', 'measure'] as const) {
        expect(note[k], `note ${i} ${k}`).toBe(want[k])
      }
      for (const k of ['startBeat', 'durationBeats', 'startSec', 'durSec'] as const) {
        expect(note[k], `note ${i} ${k}`).toBeCloseTo(want[k], 9)
      }
    })
  })
})

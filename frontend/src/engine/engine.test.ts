// Ports of backend/tests/test_melody.py and test_quantize.py, plus the browser-only
// tempo/key estimators.
import { describe, expect, it } from 'vitest'
import { ACCIDENTAL_COLOR, colorForPitchClass, noteName, octaveOf } from '../colors'
import { reduceToMelody } from './melody'
import {
  estimateKey,
  estimateTempo,
  pyRound,
  quantizeNotes,
  snapToKey,
  transposeToWhiteKey,
} from './quantize'
import { padForConcatBug, windowCount } from './windowing'

const note = (start: number, end: number, pitch: number, amplitude = 1) => ({
  start,
  end,
  pitch,
  amplitude,
})

const nonOverlapping = (ns: { start: number; end: number }[]) =>
  ns.every((a, i) => i === 0 || ns[i - 1].end <= a.start + 1e-9)

describe('reduceToMelody', () => {
  it('handles empty input', () => expect(reduceToMelody([])).toEqual([]))

  it('drops blips', () => expect(reduceToMelody([note(0, 0.02, 60)])).toEqual([]))

  it('passes non-overlapping notes through', () => {
    const out = reduceToMelody([note(0, 0.5, 60), note(0.5, 1, 62)])
    expect(out.map((n) => n.pitch)).toEqual([60, 62])
  })

  it('is monophonic, highest pitch wins', () => {
    const out = reduceToMelody([note(0, 1, 48), note(0.4, 0.9, 72)])
    expect(nonOverlapping(out)).toBe(true)
    expect(out.map((n) => n.pitch)).toContain(72)
  })

  it('preserves octave leaps', () => {
    const out = reduceToMelody([note(0, 0.5, 60), note(0.5, 1, 72)])
    expect(out.map((n) => n.pitch).sort()).toEqual([60, 72])
  })

  it('merges fragmented repeats', () => {
    const out = reduceToMelody([note(0, 0.5, 67), note(0.52, 1, 67)])
    expect(out).toHaveLength(1)
    expect(out[0].end - out[0].start).toBeGreaterThan(0.9)
  })

  it('never overlaps', () => {
    const out = reduceToMelody([note(0, 0.8, 60), note(0.2, 0.6, 64), note(0.5, 1.2, 67)])
    expect(nonOverlapping(out)).toBe(true)
  })

  it('does not mutate its input', () => {
    const input = [note(0, 1, 48), note(0.4, 0.9, 72)]
    const copy = structuredClone(input)
    reduceToMelody(input)
    expect(input).toEqual(copy)
  })
})

describe('quantizeNotes', () => {
  it('snaps onsets to the grid', () => {
    const out = quantizeNotes([note(0.02, 0.48, 60), note(0.51, 0.99, 62)], 120, 0.5)
    expect(out.map((n) => n.startBeat)).toEqual([0, 1])
    expect(out.every((n) => n.durationBeats >= 0.5)).toBe(true)
  })

  it('leaves no overlaps after snapping', () => {
    const out = quantizeNotes([note(0, 0.3, 60), note(0.1, 0.4, 64)], 120)
    out.forEach((b, i) => {
      if (i > 0) expect(out[i - 1].startBeat + out[i - 1].durationBeats).toBeLessThanOrEqual(b.startBeat + 1e-9)
    })
  })

  it('falls back on zero tempo', () => {
    expect(quantizeNotes([note(0, 0.5, 60)], 0)[0].durationBeats).toBeGreaterThanOrEqual(0.5)
  })

  it('rounds halves to even like Python', () => {
    expect([0.5, 1.5, 2.5, -0.5, -1.5, 2.4, 2.6].map(pyRound)).toEqual([0, 2, 2, -0, -2, 2, 3])
  })
})

describe('key handling', () => {
  it('snaps out-of-key notes into the key', () => {
    const out = snapToKey([{ pitch: 66 }, { pitch: 67 }, { pitch: 61 }], 'G minor')
    const gMinor = new Set([7, 9, 10, 0, 2, 3, 5])
    expect(out.every((n) => gMinor.has(n.pitch % 12))).toBe(true)
    expect(out[1].pitch).toBe(67)
  })

  it('ignores an unknown key', () => {
    expect(snapToKey([{ pitch: 61 }], '')[0].pitch).toBe(61)
  })

  it('transposes minor keys to A minor (all white keys)', () => {
    const [out, key] = transposeToWhiteKey([{ pitch: 67 }, { pitch: 70 }, { pitch: 63 }], 'G minor')
    expect(key).toBe('A minor')
    expect(out.every((n) => [0, 2, 4, 5, 7, 9, 11].includes(n.pitch % 12))).toBe(true)
    expect(out[0].pitch).toBe(69)
  })

  it('transposes major keys to C major', () => {
    const [out, key] = transposeToWhiteKey([{ pitch: 62 }], 'D major')
    expect(key).toBe('C major')
    expect(out[0].pitch).toBe(60)
  })

  it('handles flats and sharps in key names', () => {
    expect(transposeToWhiteKey([{ pitch: 63 }], 'Eb major')[0][0].pitch).toBe(60)
    expect(transposeToWhiteKey([{ pitch: 66 }], 'F# minor')[0][0].pitch).toBe(69)
  })
})

describe('colors and names', () => {
  it('matches the backend mapping', () => {
    expect(colorForPitchClass(0)).toBe('#E53935')
    expect(colorForPitchClass(9)).toBe('#8E24AA')
    expect(colorForPitchClass(11)).toBe('#9E9E9E')
    expect(colorForPitchClass(1)).toBe(ACCIDENTAL_COLOR)
    expect(colorForPitchClass(6)).toBe(ACCIDENTAL_COLOR)
    expect(noteName(60)).toBe('C')
    expect(octaveOf(60)).toBe(4)
  })
})

describe('estimators', () => {
  it('finds the key of a scale-heavy melody', () => {
    // D major arpeggios and scale, D-weighted.
    const pitches = [62, 66, 69, 74, 62, 64, 66, 67, 69, 71, 73, 74, 62, 69, 66, 62]
    expect(estimateKey(pitches.map((p, i) => note(i * 0.5, i * 0.5 + 0.45, p)))).toBe('D major')
  })

  it('finds the tempo of a regular pulse', () => {
    const fps = 22050 / 256
    for (const bpm of [80, 100, 128]) {
      const env = new Float32Array(Math.round(fps * 20))
      for (let t = 0; t < 20; t += 60 / bpm) env[Math.round(t * fps)] = 1
      expect(Math.abs(estimateTempo(env, fps) - bpm)).toBeLessThan(2)
    }
  })

  it('ignores a constant floor under the pulse', () => {
    // Regression: without mean removal, a noise floor pulled every estimate to ~120 BPM.
    const fps = 22050 / 256
    for (const bpm of [72, 100, 140]) {
      const env = new Float32Array(Math.round(fps * 20)).fill(5)
      for (let t = 0; t < 20; t += 60 / bpm) env[Math.round(t * fps)] += 1
      expect(Math.abs(estimateTempo(env, fps) - bpm)).toBeLessThan(2)
    }
  })

  it('falls back to 120 BPM on silence', () => {
    expect(estimateTempo(new Float32Array(1000), 86)).toBe(120)
  })
})

describe('TF.js concat-bug padding', () => {
  const H = 36164
  const P = 3840

  it('counts windows like tf.signal.frame with padEnd', () => {
    expect(windowCount(16 * H - P)).toBe(16)
    expect(windowCount(16 * H - P + 1)).toBe(17)
    expect(windowCount(Math.ceil(27.17 * 22050))).toBe(17) // the length that failed
  })

  it('adds one window of silence only when the count hits N % maxTextures === 1', () => {
    for (const windows of [17, 33, 49]) {
      const audio = new Float32Array((windows - 1) * H - P + 1).fill(0.5)
      const padded = padForConcatBug(audio, 16)
      expect(windowCount(padded.length)).toBe(windows + 1)
      expect(padded.subarray(0, audio.length)).toEqual(audio)
      expect(padded.subarray(audio.length).every((x) => x === 0)).toBe(true)
    }
    for (const windows of [16, 18, 32]) {
      const audio = new Float32Array((windows - 1) * H - P + 1)
      expect(padForConcatBug(audio, 16)).toBe(audio)
    }
  })
})

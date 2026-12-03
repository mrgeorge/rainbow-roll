import { describe, expect, it } from 'vitest'
import { EXAMPLES } from '.'

describe.each(EXAMPLES.map((ex) => [ex.label, ex.score] as const))('%s', (_, score) => {
  const [beatsPerBar] = score.timeSignature

  it('fills whole bars, with no note crossing a bar line', () => {
    const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats))
    expect(end % beatsPerBar).toBe(0)
    for (const n of score.notes) {
      const bar = Math.floor(n.startBeat / beatsPerBar)
      expect(n.startBeat + n.durationBeats).toBeLessThanOrEqual((bar + 1) * beatsPerBar + 1e-9)
    }
  })

  it('plays one note at a time, back to back', () => {
    for (let i = 1; i < score.notes.length; i++) {
      const prev = score.notes[i - 1]
      expect(score.notes[i].startBeat).toBeCloseTo(prev.startBeat + prev.durationBeats)
    }
  })

  it('sits in a comfortable range around middle C', () => {
    for (const n of score.notes) {
      expect(n.midi).toBeGreaterThanOrEqual(55) // G3
      expect(n.midi).toBeLessThanOrEqual(72) // C5
    }
  })
})

it('has distinct ids', () => {
  expect(new Set(EXAMPLES.map((e) => e.score.id)).size).toBe(EXAMPLES.length)
})

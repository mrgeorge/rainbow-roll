// Snap melody notes to a beat grid, fit them to the key, and estimate tempo + key.
// quantizeNotes / snapToKey / transposeToWhiteKey port backend/app/quantize.py exactly
// (parity.test.ts checks them). Tempo and key estimation differ: the backend analyses
// the audio with librosa, while the browser works from basic-pitch's own output.

import { NOTE_NAMES } from '../colors'
import type { QuantizedNote, RawNote } from './types'

// Coarse grid for a beginner: snap to eighth notes (0.5 beat).
export const DEFAULT_GRID = 0.5
export const MIN_DUR_BEATS = 0.5

const mod = (n: number, m: number) => ((n % m) + m) % m

/** Python's round(): halves go to the nearest even integer (Math.round goes up). */
export function pyRound(x: number): number {
  return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x)
}

/** Convert second-based notes to beat positions snapped to `grid` (tempo in BPM). */
export function quantizeNotes(
  notes: RawNote[],
  tempo: number,
  grid = DEFAULT_GRID,
  minDurBeats = MIN_DUR_BEATS,
): QuantizedNote[] {
  if (tempo <= 0) tempo = 120
  const secPerBeat = 60 / tempo

  const out: QuantizedNote[] = notes.map((n) => {
    const startBeat = pyRound(n.start / secPerBeat / grid) * grid
    const endBeat = pyRound(n.end / secPerBeat / grid) * grid
    const durationBeats = Math.max(endBeat - startBeat, minDurBeats)
    return {
      ...n,
      startBeat,
      durationBeats,
      startSec: startBeat * secPerBeat,
      durSec: durationBeats * secPerBeat,
    }
  })

  // Resolve collisions created by snapping: keep order, push starts forward.
  out.sort((a, b) => a.startBeat - b.startBeat)
  for (let i = 1; i < out.length; i++) {
    const prevEnd = out[i - 1].startBeat + out[i - 1].durationBeats
    if (out[i].startBeat < prevEnd) {
      out[i].startBeat = prevEnd
      out[i].startSec = prevEnd * secPerBeat
    }
  }
  return out
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10] // natural minor

/** Root pitch class of a key string like 'G minor' / 'Eb major', or null. */
function rootPc(key: string): number | null {
  const tonic = key.split(/\s+/).filter(Boolean)[0]
  if (!tonic || !(tonic[0].toUpperCase() in PC)) return null
  let pc = PC[tonic[0].toUpperCase()]
  if (tonic.length > 1) pc += '#♯'.includes(tonic[1]) ? 1 : 'b♭'.includes(tonic[1]) ? -1 : 0
  return mod(pc, 12)
}

function isMinor(key: string): boolean {
  const k = key.toLowerCase()
  return k.endsWith('minor') || k.includes(' min')
}

function scalePcs(key: string): Set<number> | null {
  const pc = rootPc(key)
  if (pc === null) return null
  const parts = key.split(/\s+/).filter(Boolean)
  const intervals = parts.length > 1 && parts[1].toLowerCase().startsWith('min') ? MINOR : MAJOR
  return new Set(intervals.map((i) => mod(pc + i, 12)))
}

/** Nudge out-of-key notes to the nearest in-scale pitch (≤2 semitones, down on a tie). */
export function snapToKey<T extends { pitch: number }>(notes: T[], key: string): T[] {
  const scale = scalePcs(key)
  if (!scale) return notes
  return notes.map((n) => {
    const p = n.pitch
    if (scale.has(mod(p, 12))) return n
    for (const d of [1, 2]) {
      if (scale.has(mod(p - d, 12))) return { ...n, pitch: p - d }
      if (scale.has(mod(p + d, 12))) return { ...n, pitch: p + d }
    }
    return n
  })
}

/**
 * Transpose so the home key uses only white keys (C major / A minor), by the nearest
 * shift (≤6 semitones). Every diatonic note becomes one of the 7 colors.
 */
export function transposeToWhiteKey<T extends { pitch: number }>(
  notes: T[],
  key: string,
): [T[], string] {
  const pc = rootPc(key)
  if (pc === null) return [notes, key]
  const minor = isMinor(key)
  const target = minor ? 9 : 0
  const shift = mod(target - pc + 6, 12) - 6
  return [notes.map((n) => ({ ...n, pitch: n.pitch + shift })), minor ? 'A minor' : 'C major']
}

// Krumhansl key profiles.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function pearson(a: number[], b: number[]): number {
  const n = a.length
  const ma = a.reduce((s, x) => s + x, 0) / n
  const mb = b.reduce((s, x) => s + x, 0) / n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return num / Math.sqrt(da * db)
}

/**
 * Krumhansl-Schmuckler key estimate from a pitch-class profile of the transcribed notes
 * (duration × amplitude weighted). The backend uses an audio chroma profile instead.
 */
export function estimateKey(notes: RawNote[]): string {
  const profile = new Array(12).fill(0)
  for (const n of notes) profile[mod(n.pitch, 12)] += (n.end - n.start) * n.amplitude
  let best = { corr: -1, name: 'C', mode: 'major' }
  for (let i = 0; i < 12; i++) {
    // Rotate the profile so index i is the tonic (numpy.roll(profile, i)).
    const maj = pearson(profile, MAJOR_PROFILE.map((_, j) => MAJOR_PROFILE[mod(j - i, 12)]))
    const min = pearson(profile, MINOR_PROFILE.map((_, j) => MINOR_PROFILE[mod(j - i, 12)]))
    if (maj > best.corr) best = { corr: maj, name: NOTE_NAMES[i], mode: 'major' }
    if (min > best.corr) best = { corr: min, name: NOTE_NAMES[i], mode: 'minor' }
  }
  return `${best.name} ${best.mode}`
}

/**
 * Tempo (BPM) from an onset-strength envelope sampled at `fps`, like librosa's estimator:
 * autocorrelate the mean-removed envelope (normalized per overlap, so long lags aren't
 * penalized), weight lags by a log-normal prior centred on 120 BPM, take the best lag
 * (refined by parabolic interpolation), then fold into a human 65–180 range.
 */
export function estimateTempo(envelope: ArrayLike<number>, fps: number): number {
  const n = envelope.length
  const minLag = Math.max(1, Math.floor((fps * 60) / 240))
  const maxLag = Math.min(n - 2, Math.ceil((fps * 60) / 40))
  if (maxLag <= minLag) return 120

  // Without removing the mean, the envelope's constant floor dominates the autocorrelation
  // and the estimate collapses onto the prior.
  let mean = 0
  for (let t = 0; t < n; t++) mean += envelope[t] / n
  const env = Float64Array.from(envelope, (x) => x - mean)
  const ac = (lag: number) => {
    let s = 0
    for (let t = 0; t + lag < n; t++) s += env[t] * env[t + lag]
    return s / (n - lag)
  }
  const ac0 = ac(0)
  if (!(ac0 > 0)) return 120

  const acs = new Map<number, number>()
  const acAt = (lag: number) => {
    if (!acs.has(lag)) acs.set(lag, ac(lag) / ac0)
    return acs.get(lag)!
  }
  let bestLag = -1
  let bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * fps) / lag
    const logPrior = -0.5 * Math.log2(bpm / 120) ** 2
    const score = Math.log1p(1e6 * Math.max(acAt(lag), 0)) + logPrior
    if (score > bestScore) {
      bestScore = score
      bestLag = lag
    }
  }

  // Parabolic interpolation around the peak for sub-frame lag precision.
  let lag = bestLag
  if (bestLag > minLag && bestLag < maxLag) {
    const [a, b, c] = [acAt(bestLag - 1), acAt(bestLag), acAt(bestLag + 1)]
    const denom = a - 2 * b + c
    if (denom < 0) lag = bestLag + (0.5 * (a - c)) / denom
  }

  let tempo = (60 * fps) / lag
  if (!Number.isFinite(tempo) || tempo <= 0) tempo = 120
  while (tempo < 65) tempo *= 2
  while (tempo > 180) tempo /= 2
  return tempo
}

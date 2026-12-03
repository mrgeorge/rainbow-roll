// Audio → raw notes in the browser with Spotify's basic-pitch (TensorFlow.js), using the
// same model and settings as backend/app/transcribe.py. Everything runs on this device.

import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch'
import { env, getBackend, ready } from '@tensorflow/tfjs'
import type { RawNote } from './types'
import { padForConcatBug } from './windowing'

export const SAMPLE_RATE = 22050 // basic-pitch's input rate
export const FRAMES_PER_SEC = SAMPLE_RATE / 256 // model output frame rate (FFT hop 256)

// Same settings as the backend: melody band ~C3–E6, library-default thresholds, 120 ms
// minimum note length (round(0.12 s × fps) = 10 frames).
const MELODY_BAND_HZ: [number, number] = [130, 1300]
const ONSET_THRESHOLD = 0.5
const FRAME_THRESHOLD = 0.3
const MIN_NOTE_FRAMES = 10
const ENERGY_TOLERANCE = 11

const MODEL_URL = `${import.meta.env.BASE_URL}basic-pitch/model.json`
let model: BasicPitch | null = null

/** Decode any browser-supported audio file to mono samples at basic-pitch's rate. */
export async function decodeToMono(data: ArrayBuffer): Promise<Float32Array> {
  // decodeAudioData resamples to the context's rate.
  const buf = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data)
  const mono = new Float32Array(buf.length)
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const samples = buf.getChannelData(ch)
    for (let i = 0; i < samples.length; i++) mono[i] += samples[i] / buf.numberOfChannels
  }
  return mono
}

// The Python library rounds the band edges to the nearest MIDI note; the JS port truncates.
// Nudge each edge just above its nearest note so both pick the same pitch range.
function alignToMidiEdge(hz: number): number {
  const midi = Math.round(12 * Math.log2(hz / 440) + 69)
  return 440 * 2 ** ((midi + 0.01 - 69) / 12)
}

export interface Transcription {
  notes: RawNote[]
  /** Onset strength per model frame (rise in onset activation, all pitches), for tempo. */
  onsetEnvelope: Float32Array
}

export async function transcribe(
  audio: Float32Array,
  onProgress: (fraction: number) => void = () => {},
): Promise<Transcription> {
  model ??= new BasicPitch(MODEL_URL)
  await ready()
  if (getBackend() === 'webgl') {
    audio = padForConcatBug(audio, env().getNumber('WEBGL_MAX_TEXTURES_IN_SHADER'))
  }
  const frames: number[][] = []
  const onsets: number[][] = []
  await model.evaluateModel(
    audio,
    (f, o) => {
      frames.push(...f)
      onsets.push(...o)
    },
    onProgress,
  )

  // Build the tempo envelope before note extraction, which band-limits `onsets` in place:
  // the half-wave-rectified rise in onset activation, summed over pitches (like librosa's
  // spectral-flux onset strength, but on the model's onset output).
  const onsetEnvelope = new Float32Array(onsets.length)
  for (let t = 1; t < onsets.length; t++) {
    let rise = 0
    for (let p = 0; p < onsets[t].length; p++) rise += Math.max(0, onsets[t][p] - onsets[t - 1][p])
    onsetEnvelope[t] = rise
  }

  const events = noteFramesToTime(
    outputToNotesPoly(
      frames,
      onsets,
      ONSET_THRESHOLD,
      FRAME_THRESHOLD,
      MIN_NOTE_FRAMES,
      true, // infer onsets
      alignToMidiEdge(MELODY_BAND_HZ[1]),
      alignToMidiEdge(MELODY_BAND_HZ[0]),
      true, // melodia trick
      ENERGY_TOLERANCE,
    ),
  )
  const notes = events
    .map((e) => ({
      start: e.startTimeSeconds,
      end: e.startTimeSeconds + e.durationSeconds,
      pitch: e.pitchMidi,
      amplitude: e.amplitude,
    }))
    .sort((a, b) => a.start - b.start)
  return { notes, onsetEnvelope }
}

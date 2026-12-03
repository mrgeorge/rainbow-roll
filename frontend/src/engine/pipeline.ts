// In-browser pipeline: audio file → Score, entirely on this device (nothing is uploaded).
// Mirrors backend/app/pipeline.py for the basic-pitch engine.
//
//   decode → transcribe → reduceToMelody → quantize → snapToKey → transposeToWhiteKey → score

import type { Score } from '../types'
import { reduceToMelody } from './melody'
import { estimateKey, estimateTempo, quantizeNotes, snapToKey, transposeToWhiteKey } from './quantize'
import { buildScore } from './score'
import { FRAMES_PER_SEC, SAMPLE_RATE, decodeToMono, transcribe } from './transcribe'

let lastObjectUrl: string | null = null

export async function fileToScore(
  file: File,
  onStatus: (msg: string) => void,
  onDecoded?: (durationSec: number) => void,
): Promise<Score> {
  onStatus('Decoding audio…')
  let audio: Float32Array
  try {
    audio = await decodeToMono(await file.arrayBuffer())
  } catch {
    throw new Error(`Couldn't read "${file.name}" as audio. Try an MP3, WAV, M4A or OGG file.`)
  }
  onDecoded?.(audio.length / SAMPLE_RATE)

  onStatus('Loading the transcription model…')
  const { notes, onsetEnvelope } = await transcribe(audio, (f) =>
    onStatus(`Transcribing in your browser… ${Math.round(f * 100)}%`),
  )

  const melody = reduceToMelody(notes)
  const tempo = estimateTempo(onsetEnvelope, FRAMES_PER_SEC)
  const sourceKey = estimateKey(notes)
  // Snap near-misses into the real key first, then move to an all-white-key home.
  const snapped = snapToKey(quantizeNotes(melody, tempo), sourceKey)
  const [quantized, key] = transposeToWhiteKey(snapped, sourceKey)

  // Let "Original" playback use the file itself; release the previous one.
  if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl)
  lastObjectUrl = URL.createObjectURL(file)

  return buildScore(quantized, {
    id: `local-${crypto.randomUUID().slice(0, 8)}`,
    title: file.name.replace(/\.[^.]+$/, ''),
    tempo,
    key,
    audioUrl: lastObjectUrl,
  })
}

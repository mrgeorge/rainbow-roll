// How basic-pitch splits audio into model windows, and a workaround for a TF.js bug
// that depends on the window count. Kept free of TF.js imports so it's cheap to test.

// basic-pitch frames the audio into overlapping 2 s windows (see its inference.ts).
const WINDOW_SAMPLES = 22050 * 2 - 256
const WINDOW_HOP = WINDOW_SAMPLES - 30 * 256
const LEAD_PAD = 15 * 256

/**
 * Work around a TF.js 3.x WebGL bug: concatenating N tensors fails ("Failed to compile
 * fragment shader") when N % maxTexturesInShader === 1, and basic-pitch concatenates one
 * tensor per window, so about 1 in 16 audio lengths fail. When the window count would hit
 * that case, append silence so there's one more window. Silence adds no notes.
 */
export function windowCount(samples: number): number {
  return Math.ceil((samples + LEAD_PAD) / WINDOW_HOP)
}

export function padForConcatBug(audio: Float32Array, maxTextures: number): Float32Array {
  const windows = windowCount(audio.length)
  if (maxTextures < 2 || windows % maxTextures !== 1) return audio
  const padded = new Float32Array(windows * WINDOW_HOP - LEAD_PAD + 1) // → windows + 1
  padded.set(audio)
  return padded
}

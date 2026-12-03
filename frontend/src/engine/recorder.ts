// Record audio in the browser — from this tab (e.g. an embedded YouTube player) or the
// microphone — into a mono WAV that goes through the same pipeline as an uploaded file.
// Nothing leaves the device.

export type CaptureKind = 'tab' | 'mic'

export interface Recording {
  wav: Blob
  durationSec: number
}

/** Whether this browser can capture tab audio at all (desktop Chromium in practice). */
export function canCaptureTab(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia
}

export function canCaptureMic(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

// Raw signal, not "call" processing: echo cancellation etc. would mangle music.
const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }

export async function openStream(kind: CaptureKind): Promise<MediaStream> {
  if (kind === 'mic') {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO })
    } catch (e) {
      throw new Error(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in the address bar and try again.'
          : "Couldn't open the microphone.",
      )
    }
  }

  let stream: MediaStream
  try {
    // Chrome needs video in the request; we drop it right away. preferCurrentTab makes the
    // picker offer just this tab, which is where the embedded player is.
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { ...RAW_AUDIO, suppressLocalAudioPlayback: false },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
      surfaceSwitching: 'exclude',
    } as DisplayMediaStreamOptions)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotAllowedError') {
      throw new Error('Recording was cancelled. Click Record and choose "Share this tab" to try again.')
    }
    throw new Error("This browser can't record tab audio. Try Chrome or Edge on a computer.")
  }
  stream.getVideoTracks().forEach((t) => t.stop())
  if (stream.getAudioTracks().length === 0) {
    throw new Error(
      'No audio was shared. In Chrome or Edge, keep "Also share tab audio" switched on. ' +
        "Firefox and Safari can't share tab audio.",
    )
  }
  return stream
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const header = new DataView(new ArrayBuffer(44))
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) header.setUint8(offset + i, s.charCodeAt(i))
  }
  const dataBytes = samples.length * 2
  ascii(0, 'RIFF')
  header.setUint32(4, 36 + dataBytes, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  header.setUint32(16, 16, true) // fmt chunk size
  header.setUint16(20, 1, true) // PCM
  header.setUint16(22, 1, true) // mono
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * 2, true) // byte rate
  header.setUint16(32, 2, true) // block align
  header.setUint16(34, 16, true) // bits per sample
  ascii(36, 'data')
  header.setUint32(40, dataBytes, true)

  const pcm = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return new Blob([header.buffer, pcm.buffer], { type: 'audio/wav' })
}

export interface RecorderEvents {
  maxSec: number
  onTick: (elapsedSec: number) => void
  onLevel: (level: number) => void // 0..1, roughly perceptual
  onEnd: () => void // stopped by itself: max length reached or sharing ended
}

export class Recorder {
  private chunks: Float32Array[] = []
  private frames = 0
  private raf = 0
  private ended = false
  private finished: Promise<Recording> | null = null
  private ctx: AudioContext
  private stream: MediaStream
  private node: AudioWorkletNode
  private analyser: AnalyserNode
  private events: RecorderEvents

  private constructor(
    ctx: AudioContext,
    stream: MediaStream,
    node: AudioWorkletNode,
    analyser: AnalyserNode,
    events: RecorderEvents,
  ) {
    this.ctx = ctx
    this.stream = stream
    this.node = node
    this.analyser = analyser
    this.events = events
  }

  /** `ctx` should be created in the click handler, before any await, so it may start. */
  static async start(ctx: AudioContext, stream: MediaStream, events: RecorderEvents): Promise<Recorder> {
    await ctx.audioWorklet.addModule(new URL('./recorder-worklet.js', import.meta.url))
    await ctx.resume()
    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'rainbow-recorder', { numberOfOutputs: 0 })
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    source.connect(node)
    source.connect(analyser)

    const rec = new Recorder(ctx, stream, node, analyser, events)
    node.port.onmessage = (e: MessageEvent<Float32Array>) => rec.onChunk(e.data)
    stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => rec.endBySelf()))
    rec.meter()
    return rec
  }

  private onChunk(chunk: Float32Array) {
    if (this.finished) return
    this.chunks.push(chunk)
    this.frames += chunk.length
    const sec = this.frames / this.ctx.sampleRate
    this.events.onTick(sec)
    if (sec >= this.events.maxSec) this.endBySelf()
  }

  private meter() {
    const data = new Float32Array(this.analyser.fftSize)
    let last = 0
    const tick = (t: number) => {
      if (t - last > 66) {
        last = t
        this.analyser.getFloatTimeDomainData(data)
        let sum = 0
        for (const s of data) sum += s * s
        const rms = Math.sqrt(sum / data.length)
        // -48 dB → 0, 0 dB → 1
        this.events.onLevel(Math.max(0, Math.min(1, 1 + (20 * Math.log10(rms + 1e-9)) / 48)))
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  private endBySelf() {
    if (this.ended || this.finished) return
    this.ended = true
    this.events.onEnd()
  }

  /** Stop and return the recording. Safe to call more than once. */
  finish(): Promise<Recording> {
    if (!this.finished) {
      this.release()
      const samples = new Float32Array(this.frames)
      let o = 0
      for (const c of this.chunks) {
        samples.set(c, o)
        o += c.length
      }
      this.chunks = []
      this.finished = Promise.resolve({
        wav: encodeWav(samples, this.ctx.sampleRate),
        durationSec: samples.length / this.ctx.sampleRate,
      })
    }
    return this.finished
  }

  /** Stop and throw the audio away. */
  cancel() {
    this.release()
    this.chunks = []
    this.finished = Promise.resolve({ wav: new Blob(), durationSec: 0 })
  }

  private release() {
    cancelAnimationFrame(this.raf)
    this.node.port.onmessage = null
    this.stream.getTracks().forEach((t) => t.stop())
    void this.ctx.close()
  }
}

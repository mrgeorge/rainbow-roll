import * as Tone from 'tone'
import type { Score } from './types'

// Schedules a Score on Tone.Transport and reports the playhead position (in beats)
// via onTick. Tempo can be scaled for slow practice without changing the score.
export class Player {
  private synth: Tone.PolySynth | null = null
  private raf = 0
  private score: Score | null = null
  private baseTempo = 120
  onTick: (beat: number) => void = () => {}
  onEnd: () => void = () => {}

  // Lazily (re)create the synth. Needed because React StrictMode's mount/unmount
  // double-invoke disposes it; we just rebuild on next play().
  private ensureSynth(): Tone.PolySynth {
    if (!this.synth) {
      this.synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.3 },
      }).toDestination()
    }
    return this.synth
  }

  load(score: Score) {
    this.stop()
    this.score = score
    this.baseTempo = score.tempo || 120
    Tone.getTransport().bpm.value = this.baseTempo
  }

  setTempoScale(scale: number) {
    Tone.getTransport().bpm.value = this.baseTempo * scale
  }

  private midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12)
  }

  // Beat number -> Tone "bars:beats:sixteenths" so scheduling tracks the tempo (bpm),
  // making the tempo slider actually slow the synth down.
  private beatToBBT(beat: number): string {
    const bars = Math.floor(beat / 4)
    const beats = Math.floor(beat - bars * 4)
    const sixteenths = (beat - bars * 4 - beats) * 4
    return `${bars}:${beats}:${sixteenths}`
  }

  async play() {
    if (!this.score) return
    await Tone.start()
    const synth = this.ensureSynth()
    const t = Tone.getTransport()

    t.cancel()
    let endBeat = 0
    for (const n of this.score.notes) {
      t.schedule((time) => {
        const secPerBeat = 60 / t.bpm.value // live, so duration scales with tempo
        synth.triggerAttackRelease(this.midiToFreq(n.midi), n.durationBeats * secPerBeat, time)
      }, this.beatToBBT(n.startBeat))
      endBeat = Math.max(endBeat, n.startBeat + n.durationBeats)
    }
    t.schedule(() => {
      this.stop()
      this.onEnd()
    }, this.beatToBBT(endBeat + 0.5))

    t.start()
    const tick = () => {
      this.onTick(t.ticks / t.PPQ)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  pause() {
    Tone.getTransport().pause()
    cancelAnimationFrame(this.raf)
  }

  seek(beat: number) {
    // Position the transport; play() resumes from here, and live playback jumps.
    const t = Tone.getTransport()
    t.ticks = Math.max(0, Math.round(beat * t.PPQ))
  }

  stop() {
    const t = Tone.getTransport()
    t.stop()
    t.cancel()
    t.ticks = 0
    cancelAnimationFrame(this.raf)
    this.onTick(0)
  }

  dispose() {
    this.stop()
    this.synth?.dispose()
    this.synth = null
  }
}

// Plays the original source recording via an <audio> element, reporting the
// playhead in beats (so it shares the same cursor as the synth). The tempo slider
// maps to playbackRate; browsers preserve pitch by default so slow-down stays in tune.
export class AudioTrack {
  private el: HTMLAudioElement
  private raf = 0
  private secPerBeat = 0.5
  onTick: (beat: number) => void = () => {}
  onEnd: () => void = () => {}

  constructor() {
    this.el = new Audio()
    this.el.preload = 'auto'
    // preservesPitch is the standard name; keep prefixed fallback for older WebKit.
    this.el.preservesPitch = true
    this.el.addEventListener('ended', () => {
      cancelAnimationFrame(this.raf)
      this.onTick(0)
      this.onEnd()
    })
  }

  get available(): boolean {
    return !!this.el.getAttribute('src')
  }

  load(url: string | null, tempo: number) {
    this.stop()
    this.secPerBeat = 60 / (tempo || 120)
    if (url) this.el.src = url
    else this.el.removeAttribute('src')
  }

  setTempoScale(scale: number) {
    this.el.playbackRate = scale
    this.el.preservesPitch = true
  }

  async play() {
    if (!this.available) return
    await this.el.play()
    const tick = () => {
      this.onTick(this.el.currentTime / this.secPerBeat)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  pause() {
    this.el.pause()
    cancelAnimationFrame(this.raf)
  }

  seek(beat: number) {
    try {
      this.el.currentTime = beat * this.secPerBeat
    } catch {
      /* not seekable yet */
    }
  }

  stop() {
    this.el.pause()
    try {
      this.el.currentTime = 0
    } catch {
      /* not yet seekable */
    }
    cancelAnimationFrame(this.raf)
    this.onTick(0)
  }

  dispose() {
    this.stop()
    this.el.removeAttribute('src')
  }
}

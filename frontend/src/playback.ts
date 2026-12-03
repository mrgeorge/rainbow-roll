import * as Tone from 'tone'
import type { Score } from './types'

// Real piano samples (Salamander Grand Piano, see public/piano/README.txt), one every six
// semitones; Tone.Sampler pitch-shifts the nearest one for the notes in between.
const PIANO_NOTES = ['C2', 'F#2', 'C3', 'F#3', 'C4', 'F#4', 'C5', 'F#5', 'C6', 'F#6', 'C7']
const PIANO_URLS = Object.fromEntries(PIANO_NOTES.map((n) => [n, `${n.replace('#', 's')}.mp3`]))

type Instrument = Tone.Sampler | Tone.PolySynth

/** Mute or unmute everything Tone.js plays (the playhead keeps moving). */
export function setSynthMuted(muted: boolean) {
  Tone.getDestination().mute = muted
}

// Schedules a Score on Tone.Transport and reports the playhead position (in beats)
// via onTick. Tempo can be scaled for slow practice without changing the score.
export class Player {
  private synth: Instrument | null = null
  private loading: Promise<Instrument> | null = null
  private raf = 0
  private score: Score | null = null
  private baseTempo = 120
  onTick: (beat: number) => void = () => {}
  onEnd: () => void = () => {}

  // Lazily (re)create the instrument: the piano samples load on first play. Recreated
  // after dispose because React StrictMode's mount/unmount double-invoke disposes it.
  // Falls back to a soft synth if the samples can't load.
  private ensureSynth(): Promise<Instrument> {
    if (this.synth) return Promise.resolve(this.synth)
    if (!this.loading) {
      this.loading = new Promise<Instrument>((resolve) => {
        const piano: Tone.Sampler = new Tone.Sampler({
          urls: PIANO_URLS,
          baseUrl: `${import.meta.env.BASE_URL}piano/`,
          release: 0.8,
          onload: () => resolve(piano),
          onerror: () => {
            piano.dispose()
            resolve(
              new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'triangle' },
                envelope: { attack: 0.005, decay: 0.3, sustain: 0.2, release: 0.6 },
              }).toDestination(),
            )
          },
        }).toDestination()
      }).then((inst) => {
        this.synth = inst
        this.loading = null
        return inst
      })
    }
    return this.loading
  }

  load(score: Score) {
    this.stop()
    this.score = score
    this.baseTempo = score.tempo || 120
    Tone.getTransport().bpm.value = this.baseTempo
    void this.ensureSynth() // start fetching the piano now so Play starts promptly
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
    const synth = await this.ensureSynth()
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

  setMuted(muted: boolean) {
    this.el.muted = muted
  }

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

import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import type { Score as ScoreType } from './types'
import { NATURAL_COLORS, ACCIDENTAL_COLOR } from './colors'
import InputBar from './InputBar'
import Score from './Score'
import { Player, AudioTrack, setSynthMuted } from './playback'
import { restem, type Stem } from './api'
import { WEB_ONLY } from './config'

type SoundSource = 'original' | 'synth'

const STEMS: { value: Stem; label: string }[] = [
  { value: 'mix', label: 'Full mix' },
  { value: 'vocals', label: 'Vocals' },
  { value: 'bass', label: 'Bass' },
  { value: 'guitar', label: 'Guitar' },
  { value: 'piano', label: 'Piano' },
  { value: 'other', label: 'Other' },
]

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function App() {
  const [score, setScore] = useState<ScoreType | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [playing, setPlaying] = useState(false)
  const [playheadBeat, setPlayheadBeat] = useState(0)
  const [tempoScale, setTempoScale] = useState(1)
  const [soundSource, setSoundSource] = useState<SoundSource>('original')
  const [stem, setStem] = useState<Stem>('mix')
  // Silence playback while the playhead keeps moving, to play along on your own piano.
  const [muted, setMuted] = useState(false)

  const playerRef = useRef<Player | null>(null)
  if (!playerRef.current) playerRef.current = new Player()
  const player = playerRef.current

  const audioRef = useRef<AudioTrack | null>(null)
  if (!audioRef.current) audioRef.current = new AudioTrack()
  const audio = audioRef.current

  // Use the original recording when we have one and it's selected; else the synth.
  const useOriginal = soundSource === 'original' && !!score?.audioUrl
  const activePlayer = useOriginal ? audio : player

  useEffect(() => {
    const onTick = (beat: number) => setPlayheadBeat(beat)
    const onEnd = () => setPlaying(false)
    player.onTick = onTick
    player.onEnd = onEnd
    audio.onTick = onTick
    audio.onEnd = onEnd
    return () => {
      player.dispose()
      audio.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!score) return
    player.load(score)
    player.setTempoScale(tempoScale)
    audio.load(score.audioUrl, score.tempo)
    audio.setTempoScale(tempoScale)
    setSoundSource(score.audioUrl ? 'original' : 'synth')
    setPlaying(false)
    setPlayheadBeat(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score])

  useEffect(() => {
    player.setTempoScale(tempoScale)
    audio.setTempoScale(tempoScale)
  }, [tempoScale, player, audio])

  useEffect(() => {
    setSynthMuted(muted)
    audio.setMuted(muted)
  }, [muted, audio])

  function togglePlay() {
    if (playing) {
      activePlayer.pause()
      setPlaying(false)
    } else {
      // Make sure the other source isn't also running, then play the active one.
      ;(useOriginal ? player : audio).stop()
      activePlayer.setTempoScale(tempoScale)
      activePlayer.play()
      setPlaying(true)
    }
  }

  // A brand-new score (from the input bar / example) always starts on the full mix.
  function loadFreshScore(s: ScoreType) {
    setStem('mix')
    setScore(s)
  }

  // Switch which instrument track is rendered, re-transcribing the saved source audio.
  async function changeStem(s: Stem) {
    if (!score) return
    setStem(s)
    setLoading(true)
    setError('')
    try {
      setScore(await restem(score.id, s, score.title))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function changeSource(s: SoundSource) {
    player.stop()
    audio.stop()
    setPlaying(false)
    setSoundSource(s)
  }

  function seek(beat: number) {
    activePlayer.seek(beat)
    setPlayheadBeat(beat)
  }

  // While dragging the timeline, pause so the audio doesn't stutter forward; resume
  // from the new position when the drag ends (only if we were playing).
  const wasPlaying = useRef(false)
  function scrubStart() {
    wasPlaying.current = playing
    if (playing) {
      activePlayer.pause()
      setPlaying(false)
    }
  }
  function scrubEnd() {
    if (wasPlaying.current) {
      activePlayer.play()
      setPlaying(true)
    }
    wasPlaying.current = false
  }

  // Position within the song, in seconds (matches both the audio and the synth).
  const secPerBeat = 60 / (score?.tempo || 120)
  const totalSec = useMemo(() => {
    if (!score) return 0
    const maxBeat = score.notes.reduce((m, n) => Math.max(m, n.startBeat + n.durationBeats), 0)
    return maxBeat * secPerBeat
  }, [score, secPerBeat])
  const elapsedSec = playheadBeat * secPerBeat

  return (
    <div className="app">
      <header className="app-header no-print">
        <h1>Rainbow Roll</h1>
        <p className="tagline">Turn any song into color-coded beginner piano roll.</p>
        <p className="intro">
          {WEB_ONLY
            ? 'Transcribed right here in your browser: the audio never leaves your device.'
            : 'Transcribed right here on this computer: nothing is uploaded.'}{' '}
          Clear recordings with one main melody (a solo instrument or singing) work best.
        </p>
      </header>

      <div className="no-print">
        <InputBar
          onScore={loadFreshScore}
          onError={setError}
          onStatus={setStatus}
          loading={loading}
          setLoading={setLoading}
        />
      </div>

      {loading && (
        <div className="status no-print">
          {status ||
            'Working… downloading / transcribing. This can take from a few seconds to a couple of minutes.'}
        </div>
      )}
      {error && <div className="status error no-print">{error}</div>}

      {score && (
        <div className="result">
          <div className="result-head">
            <div>
              <h2>{score.title}</h2>
              <p className="meta">
                {score.key} · {Math.round(score.tempo)} BPM · {score.notes.length} notes
              </p>
            </div>
            <div className="controls no-print">
              {/* Re-stemming needs the backend's saved copy of the audio. */}
              {score.audioUrl?.startsWith('/api/') && (
                <label className="track-picker" title="Isolate an instrument (Demucs). First switch separates the song; then it's cached.">
                  Track
                  <select
                    value={stem}
                    onChange={(e) => changeStem(e.target.value as Stem)}
                    disabled={loading}
                  >
                    {STEMS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button onClick={togglePlay} className="play">
                {playing ? '⏸ Pause' : '▶ Play'}
              </button>
              <span className="elapsed" title="Position in the song (min:sec)">
                {fmtTime(elapsedSec)} <span className="elapsed-total">/ {fmtTime(totalSec)}</span>
              </span>
              <button
                className={muted ? 'mute active' : 'mute'}
                onClick={() => setMuted((m) => !m)}
                aria-pressed={muted}
                title="Turn the sound off to play along yourself; the playhead keeps moving"
              >
                {muted ? '🔇 Sound off' : '🔊 Sound on'}
              </button>
              {score.audioUrl && (
                <div className="sound-toggle" title="Play the original recording, or a piano playing just the notes">
                  <button
                    className={useOriginal ? 'active' : ''}
                    onClick={() => changeSource('original')}
                  >
                    Original
                  </button>
                  <button
                    className={!useOriginal ? 'active' : ''}
                    onClick={() => changeSource('synth')}
                  >
                    Piano
                  </button>
                </div>
              )}
              <label className="tempo">
                Tempo
                <input
                  type="range"
                  min={0.4}
                  max={1.2}
                  step={0.05}
                  value={tempoScale}
                  onChange={(e) => setTempoScale(Number(e.target.value))}
                />
                {Math.round(tempoScale * 100)}%
              </label>
              <button onClick={() => window.print()}>🖨 Print / PDF</button>
            </div>
          </div>

          <Score
            score={score}
            playheadBeat={playheadBeat}
            onSeek={seek}
            onScrubStart={scrubStart}
            onScrubEnd={scrubEnd}
          />

          <div className="legend">
            {NATURAL_COLORS.map((c) => (
              <span key={c.note} className="legend-item">
                <span className="swatch" style={{ background: c.color }} />
                {c.note}
              </span>
            ))}
            <span className="legend-item">
              <span className="swatch" style={{ background: ACCIDENTAL_COLOR }} />
              ♯/♭
            </span>
          </div>
          <p className="disclaimer no-print">
            Transcription is automatic and imperfect on dense recordings — aim for a
            recognizable melody, not a perfect score. Melodies are transposed to an
            easy all-white-key home ({score.key}) to keep colors simple, so the pitch
            may differ from the original recording.
          </p>
        </div>
      )}

      <footer className="app-footer no-print">
        <a href="https://mattneligeorge.com/projects/rainbow-roll/">About Rainbow Roll</a>
        {' · '}
        <a href="https://github.com/mrgeorge/rainbow-roll">Source on GitHub</a>
      </footer>
    </div>
  )
}

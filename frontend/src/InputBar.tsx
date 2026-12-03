import { useRef, useState } from 'react'
import type { Score } from './types'
import type { Engine } from './api'
import { transcribe, recordFixed, recordStart, recordStop } from './api'
import { EXAMPLES } from './examples'
import { WEB_ONLY } from './config'
import { logUsage, type UsageEvent } from './telemetry'
import { useRecorder } from './useRecorder'
import { canCaptureMic, canCaptureTab, type Recording } from './engine/recorder'
import RecordStatus from './RecordStatus'
import { loadPipeline } from './engine/loadPipeline'
import YouTubePane, { YOUTUBE_MAX_SEC } from './YouTubePane'
import SourceIcon, { type SourceIconName } from './SourceIcon'

type Tab = 'title' | 'url' | 'file' | 'youtube' | 'mic' | 'record'

// Backend tabs need the local Python server, so the web-only build hides them. The
// embedded-YouTube tab is web-only: locally, "YouTube URL" downloads the audio instead.
const TABS: {
  id: Tab
  label: string
  icon?: SourceIconName
  backend?: boolean
  webOnly?: boolean
}[] = [
  { id: 'title', label: 'Song title', backend: true },
  { id: 'url', label: 'YouTube URL', icon: 'youtube', backend: true },
  { id: 'youtube', label: 'YouTube', icon: 'youtube', webOnly: true },
  { id: 'file', label: 'Audio file', icon: 'file' },
  { id: 'mic', label: 'Microphone', icon: 'mic' },
  { id: 'record', label: "Record what's playing", backend: true },
]
const visibleTabs = TABS.filter((t) => (WEB_ONLY ? !t.backend : !t.webOnly))
const isBackendTab = (t: Tab) => !!TABS.find((x) => x.id === t)?.backend

const MIC_MAX_SEC = 300

// What to log about the audio being transcribed (never the audio itself).
type AudioMeta = Pick<UsageEvent, 'source' | 'name' | 'ref'>

interface Props {
  onScore: (s: Score) => void
  onError: (msg: string) => void
  onStatus: (msg: string) => void
  loading: boolean
  setLoading: (b: boolean) => void
}

export default function InputBar({ onScore, onError, onStatus, loading, setLoading }: Props) {
  // Open on the first tab, except where YouTube can't be recorded (phones, Safari, Firefox).
  const [tab, setTab] = useState<Tab>(() =>
    !WEB_ONLY ? 'title' : canCaptureTab() ? 'youtube' : 'file',
  )
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [seconds, setSeconds] = useState(20)
  const [recordId, setRecordId] = useState<string | null>(null)
  const [engine, setEngine] = useState<Engine>('basic-pitch')

  async function run(fn: () => Promise<Score>) {
    setLoading(true)
    onError('')
    try {
      onScore(await fn())
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
      onStatus('')
    }
  }

  // Transcribe audio in this browser: a picked file or a recording. The engine (and
  // TensorFlow.js) loads on first use so the page itself stays light.
  // Logs the audio's metadata and the outcome (never the audio or the notes).
  function transcribeFile(file: File, source: AudioMeta = { source: 'file', name: file.name }) {
    const started = performance.now()
    let durationSec: number | undefined
    const meta = { ...source, fileType: file.type, fileBytes: file.size }
    run(async () => {
      try {
        onStatus('Loading the transcription engine…')
        const { fileToScore } = await loadPipeline()
        const score = await fileToScore(file, onStatus, (d) => (durationSec = d))
        logUsage({
          ...meta,
          durationSec,
          ok: true,
          notes: score.notes.length,
          tempo: score.tempo,
          key: score.key,
          elapsedMs: performance.now() - started,
        })
        return score
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        logUsage({ ...meta, durationSec, ok: false, error, elapsedMs: performance.now() - started })
        throw e
      }
    })
  }

  // Recordings (YouTube tab audio or microphone) become a WAV "file" named after their source.
  const recordingMeta = useRef<AudioMeta | null>(null)
  const recorder = useRecorder((rec: Recording) => {
    const meta = recordingMeta.current
    recordingMeta.current = null
    if (!meta || rec.durationSec < 0.5) {
      onError('The recording was too short to transcribe.')
      return
    }
    transcribeFile(new File([rec.wav], `${meta.name}.wav`, { type: 'audio/wav' }), meta)
  })

  async function startRecording(kind: 'tab' | 'mic', meta: AudioMeta, maxSec: number) {
    recordingMeta.current = meta
    try {
      await recorder.start(kind, maxSec)
    } catch (e) {
      recordingMeta.current = null
      throw e
    }
    // Warm up the engine now, so a page left open across a deploy finds out before the
    // user spends time recording rather than after.
    loadPipeline().catch((e: unknown) => {
      recorder.cancel()
      recordingMeta.current = null
      onError(e instanceof Error ? e.message : String(e))
    })
  }

  async function startMic() {
    onError('')
    try {
      await startRecording('mic', { source: 'mic', name: 'Microphone recording' }, MIC_MAX_SEC)
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    }
  }

  async function startManual() {
    onError('')
    try {
      const { recordId } = await recordStart()
      setRecordId(recordId)
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    }
  }

  async function stopManual() {
    if (!recordId) return
    const id = recordId
    setRecordId(null)
    await run(() => recordStop(id, engine))
  }

  const busy = loading || recordId !== null || recorder.state.kind !== null

  return (
    <div className="inputbar">
      {visibleTabs.length > 1 && (
        <div className="tabs">
          {visibleTabs.map((t) => (
            <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.icon && <SourceIcon name={t.icon} />}
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Engine choice applies to backend inputs; in-browser inputs always use basic-pitch. */}
      {isBackendTab(tab) && (
      <div className="engine-row">
        <span className="engine-label">Engine:</span>
        <label className={engine === 'basic-pitch' ? 'active' : ''}>
          <input
            type="radio"
            name="engine"
            checked={engine === 'basic-pitch'}
            onChange={() => setEngine('basic-pitch')}
            disabled={busy}
          />
          basic-pitch <span className="engine-note">fast</span>
        </label>
        <label className={engine === 'mt3' ? 'active' : ''}>
          <input
            type="radio"
            name="engine"
            checked={engine === 'mt3'}
            onChange={() => setEngine('mt3')}
            disabled={busy}
          />
          MT3 <span className="engine-note">multi-track · slower, best on short clips</span>
        </label>
      </div>
      )}

      <div className="tab-body">
        {tab === 'title' && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              if (title.trim()) run(() => transcribe({ query: title.trim(), engine }))
            }}
          >
            <input
              placeholder="e.g. Für Elise"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
            />
            <button type="submit" disabled={busy || !title.trim()}>
              Generate
            </button>
          </form>
        )}

        {tab === 'url' && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              if (url.trim()) run(() => transcribe({ url: url.trim(), engine }))
            }}
          >
            <input
              placeholder="https://www.youtube.com/watch?v=…  (or a Spotify link)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
            <button type="submit" disabled={busy || !url.trim()}>
              Generate
            </button>
          </form>
        )}

        {tab === 'file' && (
          <div className="file-pane">
            <label
              className={`file-pick${busy ? ' disabled' : ''}`}
              onClick={() => void loadPipeline().catch(() => {})} // warm up while the picker is open
            >
              <input
                type="file"
                accept="audio/*"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // allow picking the same file again
                  if (file) transcribeFile(file)
                }}
              />
              Choose an audio file…
            </label>
          </div>
        )}

        {tab === 'youtube' && (
          <YouTubePane
            busy={loading}
            recorder={recorder.state}
            onRecord={(meta) => startRecording('tab', { source: 'youtube', ...meta }, YOUTUBE_MAX_SEC)}
            onStop={() => void recorder.stop()}
            onError={onError}
          />
        )}

        {tab === 'mic' && (
          <div className="mic-pane">
            {!canCaptureMic() ? (
              <p className="hint">This browser can't record from a microphone.</p>
            ) : recorder.state.kind === 'mic' ? (
              <RecordStatus
                elapsed={recorder.state.elapsed}
                level={recorder.state.level}
                maxSec={MIC_MAX_SEC}
                silentHint="Not hearing anything. Is the right microphone selected?"
                onStop={() => void recorder.stop()}
              />
            ) : (
              <button className="record-btn" onClick={startMic} disabled={busy}>
                ⏺ Record
              </button>
            )}
            <p className="hint">
              Hold your device near a speaker, or play or hum the tune yourself. The recording
              stays on your device. Quiet rooms and one instrument at a time work best.
            </p>
          </div>
        )}

        {tab === 'record' && (
          <div className="record-pane">
            <p className="hint">
              Start the song in Spotify (or anything), then capture it off the sound card.
              Audio is recorded from your Mac’s output, not the microphone, and stays on this machine.
            </p>
            <div className="row record-controls">
              {recordId ? (
                <button className="recording" onClick={stopManual}>
                  ⏹ Stop &amp; transcribe
                </button>
              ) : (
                <button onClick={startManual} disabled={loading}>
                  ⏺ Record (manual)
                </button>
              )}
              <span className="or">or</span>
              <label className="fixed">
                <input
                  type="number"
                  min={3}
                  max={120}
                  value={seconds}
                  onChange={(e) => setSeconds(Number(e.target.value))}
                  disabled={busy}
                />
                sec
              </label>
              <button onClick={() => run(() => recordFixed(seconds, engine))} disabled={busy}>
                Record {seconds}s
              </button>
            </div>
            {recordId && <p className="recording-indicator">● Recording… play the song now.</p>}
          </div>
        )}

        <div className="examples">
          <span className="examples-label">Examples:</span>
          {EXAMPLES.map(({ label, score }) => (
            <button
              key={score.id}
              type="button"
              className="example-chip"
              onClick={() => {
                onError('')
                onScore(score)
                logUsage({ source: 'example', name: score.title, ok: true })
              }}
              disabled={busy}
            >
              {label}
            </button>
          ))}
        </div>

      </div>
    </div>
  )
}

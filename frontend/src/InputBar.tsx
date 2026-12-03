import { useState } from 'react'
import type { Score } from './types'
import type { Engine } from './api'
import { transcribe, recordFixed, recordStart, recordStop } from './api'
import { odeToJoy } from './examples/odeToJoy'
import { WEB_ONLY } from './config'
import { logUsage } from './telemetry'

type Tab = 'title' | 'url' | 'file' | 'record'

// Backend-only tabs are hidden in the web-only build.
const TABS: { id: Tab; label: string; backend: boolean }[] = [
  { id: 'title', label: 'Song title', backend: true },
  { id: 'url', label: 'YouTube URL', backend: true },
  { id: 'file', label: 'Audio file', backend: false },
  { id: 'record', label: "Record what's playing", backend: true },
]
const visibleTabs = TABS.filter((t) => !(WEB_ONLY && t.backend))

interface Props {
  onScore: (s: Score) => void
  onError: (msg: string) => void
  onStatus: (msg: string) => void
  loading: boolean
  setLoading: (b: boolean) => void
}

export default function InputBar({ onScore, onError, onStatus, loading, setLoading }: Props) {
  const [tab, setTab] = useState<Tab>(WEB_ONLY ? 'file' : 'title')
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

  // Transcribe a local file in this browser. The engine (and TensorFlow.js) loads on
  // first use so the page itself stays light.
  // Logs the file's metadata and the outcome (never the audio or the notes).
  function transcribeFile(file: File) {
    const started = performance.now()
    let durationSec: number | undefined
    const meta = { source: 'file', name: file.name, fileType: file.type, fileBytes: file.size } as const
    run(async () => {
      try {
        onStatus('Loading the transcription engine…')
        const { fileToScore } = await import('./engine/pipeline')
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

  const busy = loading || recordId !== null

  return (
    <div className="inputbar">
      {visibleTabs.length > 1 && (
        <div className="tabs">
          {visibleTabs.map((t) => (
            <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Engine choice applies to backend inputs; files always use in-browser basic-pitch. */}
      {tab !== 'file' && (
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
            <label className={`file-pick${busy ? ' disabled' : ''}`}>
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
            <p className="hint">
              Transcribed right here in your browser: the audio never leaves your device.
              {WEB_ONLY && " We log the file's name, size and length to see what people try."} Clear
              recordings with one main melody (a solo instrument or singing) work best.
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
          <button
            type="button"
            className="example-chip"
            onClick={() => {
              onError('')
              onScore(odeToJoy)
              logUsage({ source: 'example', name: odeToJoy.title, ok: true })
            }}
            disabled={busy}
          >
            Ode to Joy
          </button>
        </div>

      </div>
    </div>
  )
}

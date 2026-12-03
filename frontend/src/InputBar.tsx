import { useState } from 'react'
import type { Score } from './types'
import type { Engine } from './api'
import { transcribe, recordFixed, recordStart, recordStop } from './api'
import { odeToJoy } from './examples/odeToJoy'

type Tab = 'title' | 'url' | 'record'

interface Props {
  onScore: (s: Score) => void
  onError: (msg: string) => void
  loading: boolean
  setLoading: (b: boolean) => void
}

export default function InputBar({ onScore, onError, loading, setLoading }: Props) {
  const [tab, setTab] = useState<Tab>('title')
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

  const busy = loading || recordId !== null

  return (
    <div className="inputbar">
      <div className="tabs">
        <button className={tab === 'title' ? 'active' : ''} onClick={() => setTab('title')}>
          Song title
        </button>
        <button className={tab === 'url' ? 'active' : ''} onClick={() => setTab('url')}>
          YouTube URL
        </button>
        <button className={tab === 'record' ? 'active' : ''} onClick={() => setTab('record')}>
          Record what's playing
        </button>
      </div>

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

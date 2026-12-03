// YouTube input for the hosted demo: paste a link, the video plays in a small embedded
// player, and we record this tab's audio while it plays. Typing words instead of a link
// offers a YouTube search in a new tab (searching here would need an API key).

import { useCallback, useEffect, useRef, useState } from 'react'
import RecordStatus from './RecordStatus'
import { canCaptureTab } from './engine/recorder'
import type { RecorderState } from './useRecorder'
import {
  NotEmbeddable,
  PlayerBridge,
  PlayerState,
  embedUrl,
  fetchVideoInfo,
  parseVideoId,
  searchUrl,
  watchUrl,
  type VideoInfo,
} from './youtube'

export const YOUTUBE_MAX_SEC = 300

interface Props {
  busy: boolean
  recorder: RecorderState
  onRecord: (meta: { name: string; ref: string }) => Promise<void> // throws if it can't start
  onStop: () => void
  onError: (msg: string) => void
}

const PLAYER_ERRORS: Record<number, string> = {
  2: "That doesn't look like a valid video link.",
  5: "This video can't play in the embedded player.",
  100: 'That video was removed or is private.',
  101: "This video's owner doesn't allow it to play on other sites.",
  150: "This video's owner doesn't allow it to play on other sites.",
  153: "YouTube couldn't verify this site, so the video won't play here.",
}

export default function YouTubePane({ busy, recorder, onRecord, onStop, onError }: Props) {
  const [text, setText] = useState('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [info, setInfo] = useState<VideoInfo | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const bridge = useRef<PlayerBridge | null>(null)
  const recordingHere = recorder.kind === 'tab'
  // The player bridge outlives renders, so it reads these through refs.
  const recordingRef = useRef(false)
  const onStopRef = useRef(onStop)
  useEffect(() => {
    recordingRef.current = recordingHere
    onStopRef.current = onStop
  })

  // Look up the title (and catch non-embeddable videos early) whenever the video changes.
  useEffect(() => {
    if (!videoId) return
    let live = true
    setInfo(null)
    setBlocked(null)
    fetchVideoInfo(videoId)
      .then((i) => live && setInfo(i))
      .catch((e) => live && setBlocked(e instanceof NotEmbeddable ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [videoId])

  useEffect(() => () => bridge.current?.dispose(), [])

  const attachPlayer = useCallback((iframe: HTMLIFrameElement | null) => {
    bridge.current?.dispose()
    bridge.current = iframe
      ? new PlayerBridge(iframe, {
          onState: (s) => {
            if (s === PlayerState.ENDED && recordingRef.current) onStopRef.current()
          },
          onError: (code) => setBlocked(PLAYER_ERRORS[code] ?? "This video can't play here."),
        })
      : null
  }, [])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const id = parseVideoId(text)
    if (id) {
      if (id !== videoId) setVideoId(id)
    } else if (text.trim()) {
      window.open(searchUrl(text), '_blank', 'noopener')
    }
  }

  async function record() {
    if (!videoId) return
    onError('')
    try {
      await onRecord({ name: info?.title || `YouTube ${videoId}`, ref: videoId })
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
      return
    }
    // Start the song from the top now that we're listening.
    bridge.current?.command('seekTo', [0, true])
    bridge.current?.command('playVideo')
  }

  function stop() {
    bridge.current?.command('pauseVideo')
    onStop()
  }

  const typedId = parseVideoId(text)
  const typedWords = text.trim() && !typedId

  if (!canCaptureTab()) {
    return (
      <p className="hint">
        Recording a YouTube video needs Chrome or Edge on a computer. You can still pick an
        audio file, or use the microphone.
      </p>
    )
  }

  return (
    <div className="yt-pane">
      <form className="row" onSubmit={submit}>
        <input
          placeholder="Paste a YouTube link, or type a song to search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          aria-label="YouTube link or search"
        />
        {typedWords ? (
          <a className="button-link" href={searchUrl(text)} target="_blank" rel="noopener noreferrer">
            Search YouTube ↗
          </a>
        ) : (
          <button type="submit" disabled={busy || !typedId}>
            Load
          </button>
        )}
      </form>
      <p className="hint">
        {typedWords
          ? 'Search opens YouTube in a new tab. Copy the video’s link and paste it here.'
          : 'The video plays here and is recorded from this tab. Your browser will ask to share it: ' +
            'choose this tab and keep “Also share tab audio” on.'}
      </p>

      {videoId && (
        <div className="yt-player">
          {blocked ? (
            <p className="yt-blocked">
              {blocked} Try another upload of the song, such as a piano cover or lyric video.{' '}
              <a href={watchUrl(videoId)} target="_blank" rel="noopener noreferrer">
                Open on YouTube ↗
              </a>
            </p>
          ) : (
            <>
              <iframe
                key={videoId}
                ref={attachPlayer}
                src={embedUrl(videoId, window.location.origin)}
                title={info?.title ?? 'YouTube video'}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
              <div className="yt-side">
                {info && (
                  <p className="yt-meta">
                    <strong>{info.title}</strong>
                    {info.author && <span> · {info.author}</span>}
                  </p>
                )}
                {recordingHere ? (
                  <RecordStatus
                    elapsed={recorder.elapsed}
                    level={recorder.level}
                    maxSec={YOUTUBE_MAX_SEC}
                    silentHint="No sound yet. Is the video playing, and was tab audio shared?"
                    onStop={stop}
                  />
                ) : (
                  <>
                    <button className="record-btn" onClick={record} disabled={busy || recorder.kind !== null}>
                      ⏺ Record from the start
                    </button>
                    <p className="hint">
                      Stops when the video ends, when you press Stop, or after{' '}
                      {YOUTUBE_MAX_SEC / 60} minutes. Shorter clips transcribe faster.
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

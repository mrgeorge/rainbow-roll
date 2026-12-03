// React wrapper around engine/recorder: one recording at a time, with live elapsed time
// and input level. Every way a recording can end (Stop, max length, the user ending the
// share from the browser's own bar) goes through onDone.

import { useEffect, useRef, useState } from 'react'
import { Recorder, openStream, type CaptureKind, type Recording } from './engine/recorder'

export interface RecorderState {
  kind: CaptureKind | null // null when idle
  elapsed: number
  level: number
}

const IDLE: RecorderState = { kind: null, elapsed: 0, level: 0 }

export function useRecorder(onDone: (rec: Recording, kind: CaptureKind) => void) {
  const [state, setState] = useState<RecorderState>(IDLE)
  const recRef = useRef<{ rec: Recorder; kind: CaptureKind } | null>(null)
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  })
  useEffect(() => () => recRef.current?.rec.cancel(), [])

  async function stop() {
    const cur = recRef.current
    if (!cur) return
    recRef.current = null
    setState(IDLE)
    const recording = await cur.rec.finish()
    onDoneRef.current(recording, cur.kind)
  }

  /** Stop and discard the recording (onDone isn't called). */
  function cancel() {
    recRef.current?.rec.cancel()
    recRef.current = null
    setState(IDLE)
  }

  /** Call straight from a click handler. Throws a user-facing Error if it can't start. */
  async function start(kind: CaptureKind, maxSec: number) {
    if (recRef.current) return
    // Created before the first await so it counts as started by the click.
    const ctx = new AudioContext()
    try {
      const stream = await openStream(kind)
      const rec = await Recorder.start(ctx, stream, {
        maxSec,
        onTick: (elapsed) => setState((s) => ({ ...s, elapsed })),
        onLevel: (level) => setState((s) => ({ ...s, level })),
        onEnd: () => void stop(),
      })
      recRef.current = { rec, kind }
      setState({ kind, elapsed: 0, level: 0 })
    } catch (e) {
      void ctx.close()
      throw e
    }
  }

  return { state, start, stop, cancel }
}

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Score as ScoreType, Note } from './types'
import { textColorFor } from './colors'

const PX_PER_BEAT = 64
const BEATS_PER_MEASURE = 4
const LABEL_W = 92
const LANE_H = 150
const LANE_GAP = 16
const BLOCK_H = 34
const PAD_TOP = 28 // room for measure numbers

interface Props {
  score: ScoreType
  playheadBeat: number
  onSeek: (beat: number) => void
  onScrubStart: () => void
  onScrubEnd: () => void
}

function pitchY(midi: number, lo: number, hi: number, laneTop: number): number {
  const inner = LANE_H - BLOCK_H - 16
  if (hi === lo) return laneTop + 8 + inner / 2
  const frac = (midi - lo) / (hi - lo) // 0 low … 1 high
  return laneTop + 8 + (1 - frac) * inner
}

function Lane({
  label,
  notes,
  lo,
  hi,
  laneTop,
}: {
  label: string
  notes: Note[]
  lo: number
  hi: number
  laneTop: number
}) {
  return (
    <g>
      <rect
        x={0}
        y={laneTop}
        width={LABEL_W}
        height={LANE_H}
        className="lane-label-bg"
      />
      <text x={10} y={laneTop + LANE_H / 2} className="lane-label">
        {label}
      </text>
      {notes.map((n, i) => {
        const x = LABEL_W + n.startBeat * PX_PER_BEAT + 1
        const w = Math.max(n.durationBeats * PX_PER_BEAT - 2, 6)
        const y = pitchY(n.midi, lo, hi, laneTop)
        return (
          <g key={i}>
            <rect
              x={x}
              y={y}
              width={w}
              height={BLOCK_H}
              rx={6}
              fill={n.color}
              stroke="rgba(0,0,0,0.25)"
              strokeWidth={1}
            />
            <text
              x={x + w / 2}
              y={y + BLOCK_H / 2}
              className="note-label"
              fill={textColorFor(n.color)}
            >
              {n.name}
              <tspan className="note-octave" dy={0}>
                {n.octave}
              </tspan>
            </text>
          </g>
        )
      })}
    </g>
  )
}

export default function Score({ score, playheadBeat, onSeek, onScrubStart, onScrubEnd }: Props) {
  const { totalBeats, lo, hi } = useMemo(() => {
    let maxBeat = 0
    let lo = 127
    let hi = 0
    for (const n of score.notes) {
      maxBeat = Math.max(maxBeat, n.startBeat + n.durationBeats)
      lo = Math.min(lo, n.midi)
      hi = Math.max(hi, n.midi)
    }
    const measures = Math.max(1, Math.ceil(maxBeat / BEATS_PER_MEASURE))
    if (hi < lo) {
      lo = 60
      hi = 72
    }
    return { totalBeats: measures * BEATS_PER_MEASURE, lo, hi }
  }, [score])

  const width = LABEL_W + totalBeats * PX_PER_BEAT
  const rightTop = PAD_TOP
  const leftTop = PAD_TOP + LANE_H + LANE_GAP
  const height = leftTop + LANE_H + 12
  const measures = totalBeats / BEATS_PER_MEASURE

  const barlines = []
  for (let m = 0; m <= measures; m++) {
    const x = LABEL_W + m * BEATS_PER_MEASURE * PX_PER_BEAT
    barlines.push(
      <g key={m}>
        <line x1={x} y1={rightTop} x2={x} y2={leftTop + LANE_H} className="barline" />
        {m < measures && (
          <text x={x + 4} y={rightTop - 10} className="measure-num">
            {m + 1}
          </text>
        )}
      </g>,
    )
  }

  const playheadX = LABEL_W + playheadBeat * PX_PER_BEAT

  // Grab-and-drag to scrub: the playhead pins under the grab point while the timeline
  // slides beneath it (hand-tool feel), so dragging moves your position in the song.
  // A click without dragging jumps the play position to that spot.
  const scrollRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startClientX: number; startScrollLeft: number; anchorX: number } | null>(
    null,
  )
  const [grabbing, setGrabbing] = useState(false)

  function beatAt(scrollLeft: number, anchorX: number): number {
    const beat = (scrollLeft + anchorX - LABEL_W) / PX_PER_BEAT
    return Math.max(0, Math.min(beat, totalBeats))
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const anchorX = e.clientX - rect.left
    drag.current = { startClientX: e.clientX, startScrollLeft: el.scrollLeft, anchorX }
    el.setPointerCapture(e.pointerId)
    setGrabbing(true)
    onScrubStart() // pause playback so scrubbing doesn't stutter the audio forward
    onSeek(beatAt(el.scrollLeft, anchorX)) // click-to-seek; drag refines from here
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current
    const d = drag.current
    if (!el || !d) return
    e.preventDefault()
    const maxScroll = el.scrollWidth - el.clientWidth
    const next = Math.max(0, Math.min(d.startScrollLeft - (e.clientX - d.startClientX), maxScroll))
    el.scrollLeft = next
    onSeek(beatAt(next, d.anchorX))
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    scrollRef.current?.releasePointerCapture(e.pointerId)
    drag.current = null
    setGrabbing(false)
    onScrubEnd() // resume playback from the new spot if we were playing
  }

  // Keep the moving cursor in view during playback: hold it ~40% from the left as it
  // advances past that point (DAW-style follow). Skipped while dragging so the user's
  // grab wins, and only nudges forward so a paused user can scroll back to inspect.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || drag.current) return
    if (playheadBeat <= 0) {
      el.scrollLeft = 0 // stopped / new score: snap back to the start
      return
    }
    const target = playheadX - el.clientWidth * 0.4
    if (target > el.scrollLeft) el.scrollLeft = target
  }, [playheadBeat, playheadX])

  return (
    <div
      className={`score-scroll${grabbing ? ' grabbing' : ''}`}
      ref={scrollRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <svg width={width} height={height} className="score-svg">
        {/* lane backgrounds */}
        <rect x={LABEL_W} y={rightTop} width={width - LABEL_W} height={LANE_H} className="lane-bg" />
        <rect x={LABEL_W} y={leftTop} width={width - LABEL_W} height={LANE_H} className="lane-bg" />
        {barlines}
        <Lane label="Right hand" notes={score.notes} lo={lo} hi={hi} laneTop={rightTop} />
        <Lane label="Left hand" notes={score.notes} lo={lo} hi={hi} laneTop={leftTop} />
        {playheadBeat > 0 && (
          <line
            x1={playheadX}
            y1={rightTop}
            x2={playheadX}
            y2={leftTop + LANE_H}
            className="playhead"
          />
        )}
      </svg>
    </div>
  )
}

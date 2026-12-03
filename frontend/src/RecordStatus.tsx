// Live recording bar: elapsed time, an input-level meter, and Stop.

function fmt(sec: number): string {
  const s = Math.floor(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

interface Props {
  elapsed: number
  level: number
  maxSec: number
  silentHint: string
  onStop: () => void
}

export default function RecordStatus({ elapsed, level, maxSec, silentHint, onStop }: Props) {
  const silent = elapsed > 3 && level < 0.05
  return (
    <div className="rec-status">
      <span className="rec-dot" aria-hidden />
      <span className="rec-time">
        Recording {fmt(elapsed)} <span className="rec-max">/ {fmt(maxSec)}</span>
      </span>
      <span className="rec-level" role="meter" aria-label="Input level" aria-valuenow={Math.round(level * 100)}>
        <span style={{ width: `${Math.round(level * 100)}%` }} />
      </span>
      <button className="recording" onClick={onStop}>
        ⏹ Stop &amp; transcribe
      </button>
      {silent && <p className="rec-silent">{silentHint}</p>}
    </div>
  )
}

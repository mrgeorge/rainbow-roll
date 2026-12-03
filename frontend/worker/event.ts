// Usage events from the hosted demo → one Workers Analytics Engine data point.
//
// Only metadata is accepted: what kind of input, its name (file name or video title) and
// type/size/length, whether transcription worked and how long it took, and a summary of
// the result (note count, tempo, key). Never the audio or the notes. Anything else in the
// body is ignored, and every field is clamped so a bad client can't write junk of
// arbitrary size.

export const MAX_BODY_BYTES = 4096

const SOURCES = ['file', 'example', 'youtube', 'mic'] as const
export type Source = (typeof SOURCES)[number]

export interface UsageEvent {
  source: Source
  name: string // file name, the example's title, or the YouTube video's title
  fileType?: string // MIME type as the browser reports it
  fileBytes?: number
  durationSec?: number // decoded audio length
  ok: boolean
  error?: string
  notes?: number // how many notes the score has
  tempo?: number
  key?: string
  elapsedMs?: number // time from pick to score
  ref?: string // YouTube video ID
}

export interface DataPoint {
  indexes: string[]
  blobs: string[]
  doubles: number[]
}

// Column order is the dataset's schema; append new fields, never reorder.
export const BLOB_COLUMNS = ['source', 'name', 'fileType', 'outcome', 'error', 'key', 'ref'] as const
export const DOUBLE_COLUMNS = ['fileBytes', 'durationSec', 'notes', 'tempo', 'elapsedMs'] as const

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : ''
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0
}

export function toDataPoint(body: unknown): DataPoint | null {
  if (typeof body !== 'object' || body === null) return null
  const e = body as Record<string, unknown>
  const source = SOURCES.find((s) => s === e.source)
  if (!source || typeof e.ok !== 'boolean') return null
  return {
    indexes: [source],
    blobs: [
      source,
      str(e.name, 200),
      str(e.fileType, 60),
      e.ok ? 'ok' : 'error',
      str(e.error, 200),
      str(e.key, 20),
      str(e.ref, 20),
    ],
    doubles: [num(e.fileBytes), num(e.durationSec), num(e.notes), num(e.tempo), num(e.elapsedMs)],
  }
}

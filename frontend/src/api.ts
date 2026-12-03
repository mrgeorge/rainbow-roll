import type { Score } from './types'

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}))
    throw new Error(detail.detail || `Request failed (${res.status})`)
  }
  return res.json()
}

export type Stem = 'mix' | 'vocals' | 'bass' | 'guitar' | 'piano' | 'other'

// Transcription engine: 'basic-pitch' (fast, in-process) or 'mt3' (YourMT3 multi-track,
// runs in an isolated subprocess — much slower, best on short clips/recordings).
export type Engine = 'basic-pitch' | 'mt3'

// Generation always starts on the full mix (fast); the stem is chosen afterward in
// the results view, which re-transcribes the saved source audio via /restem.
export function transcribe(req: { query?: string; url?: string; engine?: Engine }): Promise<Score> {
  return postJson<Score>('/transcribe', req)
}

export function recordFixed(seconds: number, engine?: Engine): Promise<Score> {
  return postJson<Score>('/record', { seconds, engine })
}

export function recordStart(): Promise<{ recordId: string }> {
  return postJson<{ recordId: string }>('/record/start', {})
}

export function recordStop(recordId: string, engine?: Engine): Promise<Score> {
  return postJson<Score>('/record/stop', { recordId, engine })
}

export function restem(scoreId: string, stem: Stem, title: string): Promise<Score> {
  return postJson<Score>(`/score/${scoreId}/restem`, { stem, title })
}

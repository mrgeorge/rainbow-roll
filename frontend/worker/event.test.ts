import { describe, expect, it } from 'vitest'
import { BLOB_COLUMNS, DOUBLE_COLUMNS, toDataPoint } from './event'
import worker from './index'

describe('toDataPoint', () => {
  it('maps a file event onto the fixed columns', () => {
    const p = toDataPoint({
      source: 'file',
      name: 'Für Elise.mp3',
      fileType: 'audio/mpeg',
      fileBytes: 1234,
      durationSec: 61.5,
      ok: true,
      notes: 88,
      tempo: 72.4,
      key: 'C major',
      elapsedMs: 4200,
    })
    expect(p).toEqual({
      indexes: ['file'],
      blobs: ['file', 'Für Elise.mp3', 'audio/mpeg', 'ok', '', 'C major', ''],
      doubles: [1234, 61.5, 88, 72.4, 4200],
    })
    expect(p!.blobs).toHaveLength(BLOB_COLUMNS.length)
    expect(p!.doubles).toHaveLength(DOUBLE_COLUMNS.length)
  })

  it('ignores unknown fields such as notes or audio', () => {
    const p = toDataPoint({ source: 'example', name: 'Ode to Joy', ok: true, audio: 'AAAA', score: [1, 2] })
    expect(JSON.stringify(p)).not.toMatch(/AAAA|score/)
  })

  it('clamps strings and drops bad numbers', () => {
    const p = toDataPoint({ source: 'file', name: 'x'.repeat(1000), ok: false, error: 'e'.repeat(500), fileBytes: -1, tempo: NaN })
    expect(p!.blobs[1]).toHaveLength(200)
    expect(p!.blobs[3]).toBe('error')
    expect(p!.blobs[4]).toHaveLength(200)
    expect(p!.doubles[0]).toBe(0)
    expect(p!.doubles[3]).toBe(0)
  })

  it('rejects anything that is not a known event', () => {
    for (const bad of [null, 'hi', 42, {}, { source: 'spotify', ok: true }, { source: 'file' }]) {
      expect(toDataPoint(bad)).toBeNull()
    }
  })
})

describe('worker', () => {
  const written: unknown[] = []
  const env = {
    ASSETS: { fetch: async () => new Response('asset') },
    EVENTS: { writeDataPoint: (p: unknown) => void written.push(p) },
  }
  const post = (body: string) =>
    worker.fetch(new Request('https://x.test/api/event', { method: 'POST', body }), env)

  it('logs a valid event', async () => {
    const res = await post(JSON.stringify({ source: 'example', name: 'Ode to Joy', ok: true }))
    expect(res.status).toBe(204)
    expect(written).toHaveLength(1)
  })

  it('rejects bad requests without logging', async () => {
    written.length = 0
    expect((await post('not json')).status).toBe(400)
    expect((await post(JSON.stringify({ source: 'nope', ok: true }))).status).toBe(400)
    expect((await post('x'.repeat(5000))).status).toBe(413)
    const get = await worker.fetch(new Request('https://x.test/api/event'), env)
    expect(get.status).toBe(405)
    expect(written).toHaveLength(0)
  })

  it('passes everything else to the static assets', async () => {
    const res = await worker.fetch(new Request('https://x.test/whatever'), env)
    expect(await res.text()).toBe('asset')
  })
})

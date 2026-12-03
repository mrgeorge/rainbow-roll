import { describe, expect, it } from 'vitest'
import { youtubeInfo } from './youtube'
import worker from './index'

const ID = 'dQw4w9WgXcQ'
const at = (q: string) => new URL(`https://x.test/api/youtube${q}`)

describe('youtubeInfo', () => {
  it('returns title and channel from oEmbed', async () => {
    let asked = ''
    const res = await youtubeInfo(at(`?id=${ID}`), async (u) => {
      asked = u
      return Response.json({ title: 'Never Gonna Give You Up', author_name: 'Rick Astley', html: '<iframe>' })
    })
    expect(asked).toContain(encodeURIComponent(`watch?v=${ID}`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ title: 'Never Gonna Give You Up', author: 'Rick Astley' })
  })

  it('reports videos that cannot be embedded', async () => {
    const res = await youtubeInfo(at(`?id=${ID}`), async () => new Response('Unauthorized', { status: 401 }))
    expect(res.status).toBe(403)
  })

  it('maps missing videos and lookup failures', async () => {
    expect((await youtubeInfo(at(`?id=${ID}`), async () => new Response('', { status: 404 }))).status).toBe(404)
    const boom = async (): Promise<Response> => {
      throw new Error('offline')
    }
    expect((await youtubeInfo(at(`?id=${ID}`), boom)).status).toBe(502)
  })

  it('rejects anything that is not a video ID without calling out', async () => {
    let called = false
    const spy = async () => {
      called = true
      return new Response()
    }
    for (const q of ['', '?id=', '?id=short', `?id=${ID}x`, '?id=../../etc/passwd!']) {
      expect((await youtubeInfo(at(q), spy)).status).toBe(400)
    }
    expect(called).toBe(false)
  })
})

describe('worker routing', () => {
  const env = { ASSETS: { fetch: async () => new Response('asset') } }
  it('only answers GET on /api/youtube', async () => {
    const res = await worker.fetch(new Request(`https://x.test/api/youtube?id=${ID}`, { method: 'POST' }), env)
    expect(res.status).toBe(405)
  })
})

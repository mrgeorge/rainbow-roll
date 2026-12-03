// Hosted demo Worker. Static files (the web-only build) are served by Cloudflare before
// this runs; the Worker itself only handles POST /api/event (the usage log) and
// GET /api/youtube (a video's title, for the YouTube input).

import { MAX_BODY_BYTES, toDataPoint, type DataPoint } from './event'
import { youtubeInfo } from './youtube'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  EVENTS?: { writeDataPoint(point: DataPoint): void }
}

const empty = (status: number, headers?: HeadersInit) => new Response(null, { status, headers })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url
    if (pathname === '/api/youtube') {
      if (request.method !== 'GET') return empty(405, { Allow: 'GET' })
      return youtubeInfo(url)
    }
    if (pathname !== '/api/event') return env.ASSETS.fetch(request)

    if (request.method !== 'POST') return empty(405, { Allow: 'POST' })
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return empty(413)
    const text = await request.text()
    if (text.length > MAX_BODY_BYTES) return empty(413)

    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return empty(400)
    }
    const point = toDataPoint(body)
    if (!point) return empty(400)
    env.EVENTS?.writeDataPoint(point) // fire-and-forget; absent in local dev without the binding
    return empty(204)
  },
}

// YouTube helpers for the hosted demo: parse a pasted link, embed the video, and drive the
// embedded player. No API key: the player is a plain youtube-nocookie.com embed, and the
// page talks to it with the same postMessage protocol YouTube's iframe API uses, so no
// YouTube script runs in this page.

export const EMBED_ORIGIN = 'https://www.youtube-nocookie.com'

const ID = /^[A-Za-z0-9_-]{11}$/

/** The 11-character video ID from a YouTube link (or a bare ID), else null. */
export function parseVideoId(input: string): string | null {
  const s = input.trim()
  if (ID.test(s)) return s
  let url: URL
  try {
    url = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, first, second] = url.pathname.split('/')
    if (first === 'watch') id = url.searchParams.get('v')
    else if (['embed', 'shorts', 'live', 'v'].includes(first)) id = second ?? null
  }
  return id && ID.test(id) ? id : null
}

export function embedUrl(id: string, origin: string): string {
  const q = new URLSearchParams({ enablejsapi: '1', origin, rel: '0', playsinline: '1' })
  return `${EMBED_ORIGIN}/embed/${id}?${q}`
}

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`
export const searchUrl = (q: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(q.trim())}`

export interface VideoInfo {
  title: string
  author: string
}

/** Title and channel via the Worker's oEmbed lookup. Null if unknown; throws if not embeddable. */
export async function fetchVideoInfo(id: string): Promise<VideoInfo | null> {
  try {
    const res = await fetch(`/api/youtube?id=${id}`)
    if (res.status === 403) throw new NotEmbeddable()
    if (!res.ok) return null
    return (await res.json()) as VideoInfo
  } catch (e) {
    if (e instanceof NotEmbeddable) throw e
    return null
  }
}

export class NotEmbeddable extends Error {
  constructor() {
    super("This video's owner doesn't allow it to play on other sites.")
  }
}

// Player states from the iframe API.
export const PlayerState = { ENDED: 0, PLAYING: 1, PAUSED: 2 } as const

export interface PlayerEvents {
  onReady?: () => void
  onState?: (state: number) => void
  onError?: (code: number) => void
}

/** postMessage bridge to one embedded player. Degrades to nothing if YouTube changes it. */
export class PlayerBridge {
  private iframe: HTMLIFrameElement
  private events: PlayerEvents
  private ready = false
  private poll = 0

  constructor(iframe: HTMLIFrameElement, events: PlayerEvents) {
    this.iframe = iframe
    this.events = events
    window.addEventListener('message', this.onMessage)
    // Keep saying "listening" until the player answers (it ignores messages sent too early).
    this.poll = window.setInterval(() => this.post({ event: 'listening' }), 250)
    window.setTimeout(() => window.clearInterval(this.poll), 15000)
  }

  dispose() {
    window.clearInterval(this.poll)
    window.removeEventListener('message', this.onMessage)
  }

  command(func: 'playVideo' | 'pauseVideo' | 'seekTo', args: unknown[] = []) {
    this.post({ event: 'command', func, args })
  }

  private post(msg: object) {
    this.iframe.contentWindow?.postMessage(JSON.stringify({ ...msg, id: 1, channel: 'widget' }), EMBED_ORIGIN)
  }

  private onMessage = (e: MessageEvent) => {
    if (e.origin !== EMBED_ORIGIN || e.source !== this.iframe.contentWindow) return
    let data: { event?: string; info?: unknown }
    try {
      data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
    } catch {
      return
    }
    if (!this.ready && (data.event === 'onReady' || data.event === 'initialDelivery')) {
      this.ready = true
      window.clearInterval(this.poll)
      this.events.onReady?.()
    }
    if (data.event === 'onStateChange' && typeof data.info === 'number') {
      this.events.onState?.(data.info)
    } else if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
      const state = (data.info as { playerState?: unknown }).playerState
      if (typeof state === 'number') this.events.onState?.(state)
    } else if (data.event === 'onError' && typeof data.info === 'number') {
      this.events.onError?.(data.info)
    }
  }
}

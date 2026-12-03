// GET /api/youtube?id=<video id> → { title, author } from YouTube's public oEmbed endpoint
// (no API key). oEmbed answers 401 for videos whose owner disabled embedding, which we pass
// on as 403 so the page can say so before trying to play it.

const ID = /^[A-Za-z0-9_-]{11}$/

type Fetch = (input: string, init?: RequestInit & { cf?: object }) => Promise<Response>

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  })

export async function youtubeInfo(url: URL, fetchImpl: Fetch = fetch): Promise<Response> {
  const id = url.searchParams.get('id') ?? ''
  if (!ID.test(id)) return json({ error: 'bad id' }, 400)

  const oembed = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${id}`,
  )}`
  let res: Response
  try {
    res = await fetchImpl(oembed, { cf: { cacheTtl: 86400, cacheEverything: true } })
  } catch {
    return json({ error: 'lookup failed' }, 502)
  }
  if (res.status === 401 || res.status === 403) return json({ error: 'not embeddable' }, 403)
  if (!res.ok) return json({ error: 'not found' }, 404)

  const data = (await res.json()) as { title?: unknown; author_name?: unknown }
  return json({
    title: typeof data.title === 'string' ? data.title.slice(0, 300) : '',
    author: typeof data.author_name === 'string' ? data.author_name.slice(0, 200) : '',
  })
}

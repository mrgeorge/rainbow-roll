import { describe, expect, it } from 'vitest'
import { embedUrl, parseVideoId, searchUrl } from './youtube'

const ID = 'dQw4w9WgXcQ'

describe('parseVideoId', () => {
  it.each([
    ID,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&feature=share`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}?start=3`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `  https://youtu.be/${ID}  `,
  ])('finds the ID in %s', (input) => {
    expect(parseVideoId(input)).toBe(ID)
  })

  it.each([
    '',
    'für elise',
    'https://example.com/watch?v=' + ID,
    'https://www.youtube.com/watch?v=tooshort',
    'https://www.youtube.com/@RickAstleyYT',
    'https://www.youtube.com/results?search_query=fur+elise',
    'https://evil-youtube.com/watch?v=' + ID,
  ])('rejects %s', (input) => {
    expect(parseVideoId(input)).toBeNull()
  })
})

describe('urls', () => {
  it('embeds on the no-cookie domain with the JS API on', () => {
    const u = new URL(embedUrl(ID, 'https://rainbow-roll.mattneligeorge.com'))
    expect(u.origin).toBe('https://www.youtube-nocookie.com')
    expect(u.pathname).toBe(`/embed/${ID}`)
    expect(u.searchParams.get('enablejsapi')).toBe('1')
    expect(u.searchParams.get('origin')).toBe('https://rainbow-roll.mattneligeorge.com')
  })

  it('builds a search link', () => {
    expect(searchUrl(' Für Elise ')).toBe('https://www.youtube.com/results?search_query=F%C3%BCr%20Elise')
  })
})

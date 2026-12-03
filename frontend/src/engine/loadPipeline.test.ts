import { describe, expect, it } from 'vitest'
import { isChunkLoadError } from './loadPipeline'

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x.test/assets/pipeline-abc.js', // Chrome
    'error loading dynamically imported module: https://x.test/assets/pipeline-abc.js', // Firefox
    'Importing a module script failed.', // Safari
  ])('recognises %s', (msg) => {
    expect(isChunkLoadError(new TypeError(msg))).toBe(true)
  })

  it('ignores other errors', () => {
    expect(isChunkLoadError(new Error("Couldn't read the file"))).toBe(false)
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false)
  })
})

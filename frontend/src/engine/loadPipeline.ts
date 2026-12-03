// The transcription engine (TensorFlow.js and the pipeline) is a separate chunk, loaded on
// first use so the page itself stays light. Each deploy renames that chunk and removes the
// old one, so a page opened before a deploy can no longer load it. Say so plainly instead of
// showing the browser's "Failed to fetch dynamically imported module".

type Pipeline = typeof import('./pipeline')

let loading: Promise<Pipeline> | null = null

export const STALE_PAGE_MESSAGE =
  'Rainbow Roll has been updated since this page was opened. Reload the page and try again.'

// Chrome, Firefox and Safari word this differently.
export function isChunkLoadError(e: unknown): boolean {
  return (
    e instanceof Error &&
    /dynamically imported module|importing a module script failed|module script/i.test(e.message)
  )
}

/** Load the engine once; safe to call early just to warm it up. Retries after a failure. */
export function loadPipeline(): Promise<Pipeline> {
  loading ??= import('./pipeline').catch((e: unknown) => {
    loading = null
    throw isChunkLoadError(e) ? new Error(STALE_PAGE_MESSAGE) : e
  })
  return loading
}

// Usage log for the hosted demo: which inputs people try and how transcription went.
// Metadata only (file name, type, size, length, outcome, result summary). The audio and
// the notes never leave the device. The local app (with the Python backend) logs nothing.

import { WEB_ONLY } from './config'
import type { UsageEvent } from '../worker/event'

export type { UsageEvent }

export function logUsage(event: UsageEvent): void {
  if (!WEB_ONLY) return
  try {
    navigator.sendBeacon('/api/event', JSON.stringify(event))
  } catch {
    // Logging must never break the app.
  }
}

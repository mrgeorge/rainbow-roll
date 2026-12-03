// Pitch-class → color mapping. Mirrors backend/app/colors.py; used for the legend and
// by the in-browser engine (backend scores arrive with Note.color already set).

export const NATURAL_COLORS: { note: string; color: string }[] = [
  { note: 'C', color: '#E53935' }, // red
  { note: 'D', color: '#FB8C00' }, // orange
  { note: 'E', color: '#FDD835' }, // yellow
  { note: 'F', color: '#43A047' }, // green
  { note: 'G', color: '#1E88E5' }, // blue
  { note: 'A', color: '#8E24AA' }, // purple
  { note: 'B', color: '#9E9E9E' }, // gray
]

// Accidentals (black keys) render black; matches backend ACCIDENTAL_COLOR.
export const ACCIDENTAL_COLOR = '#111111'

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** Letter name (with sharp) for a MIDI note number, e.g. 60 -> 'C'. */
export function noteName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12]
}

/** Scientific-pitch octave for a MIDI note number (middle C = C4 = 60). */
export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1
}

/** Hex color for a pitch class (0..11): naturals get their color, accidentals black. */
export function colorForPitchClass(pitchClass: number): string {
  const name = NOTE_NAMES[((pitchClass % 12) + 12) % 12]
  return NATURAL_COLORS.find((c) => c.note === name)?.color ?? ACCIDENTAL_COLOR
}

// Yellow needs dark text for contrast; everything else gets white.
export function textColorFor(bgHex: string): string {
  const h = bgHex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#222222' : '#ffffff'
}

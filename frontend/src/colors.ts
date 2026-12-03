// Pitch-class color reference for the legend. Per-note colors come from the backend
// (Note.color); this mirrors backend/app/colors.py for the on-screen legend only.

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

// Yellow needs dark text for contrast; everything else gets white.
export function textColorFor(bgHex: string): string {
  const h = bgHex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#222222' : '#ffffff'
}

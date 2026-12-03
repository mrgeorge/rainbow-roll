// "I am the very model of a modern Major-General" (Gilbert & Sullivan, The Pirates of
// Penzance, 1879; public domain): the first four lines, starting on "am" (the opening "I"
// pickup is dropped so bars line up). Notes taken from the Gilbert and Sullivan Archive's
// MIDI of No. 13 (Major-General's vocal line) and moved from E♭ major up to C major.
// The two F♯s ("Waterloo", "order") are raised notes in the original too.
import { buildExample } from './buildExample'

const e = (notes: string) => notes.split(' ').map((n) => `${n}:0.5`).join(' ') // eighth notes

export const majorGeneral = buildExample({
  id: 'example-major-general',
  title: 'Modern Major-General (example)',
  tempo: 132,
  key: 'C major',
  bars: [
    // am the very model of a | modern Major-General, I've
    e('G4 A4 G4 A4 G4 A4 G4 A4'), e('G4 A4 G4 A4 G4 E4 C4 G3'),
    // information vegeta- | -ble, animal, and mineral, I
    e('F4 G4 F4 G4 F4 G4 F4 G4'), e('F4 G4 F4 G4 F4 D4 B3 G3'),
    // know the kings of England, and | I quote the fights historical, from
    e('G4 A4 G4 A4 G4 A4 G4 A4'), e('G4 A4 G4 A4 G4 E4 C4 E4'),
    // Marathon to Waterloo, in | order categorical
    e('D4 E4 D4 E4 D4 E4 F#4 G4'), `${e('G4 F#4 E4 F#4 G4 G3')} G3:1`,
  ],
})

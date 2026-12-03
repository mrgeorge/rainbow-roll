// "Twinkle, Twinkle, Little Star": the French melody "Ah! vous dirai-je, maman" (1761) with
// Jane Taylor's 1806 words; public domain. C major, all white keys.
import { buildExample } from './buildExample'

export const twinkle = buildExample({
  id: 'example-twinkle',
  title: 'Twinkle, Twinkle, Little Star (example)',
  tempo: 100,
  key: 'C major',
  bars: [
    'C4 C4 G4 G4', 'A4 A4 G4:2', 'F4 F4 E4 E4', 'D4 D4 C4:2',
    'G4 G4 F4 F4', 'E4 E4 D4:2', 'G4 G4 F4 F4', 'E4 E4 D4:2',
    'C4 C4 G4 G4', 'A4 A4 G4:2', 'F4 F4 E4 E4', 'D4 D4 C4:2',
  ],
})

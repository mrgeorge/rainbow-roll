// "Ode to Joy" (Beethoven, Symphony No. 9, 1824; public domain), main theme in C major.
// All white keys, so a beginner sees only the 7 colors.
import { buildExample } from './buildExample'

export const odeToJoy = buildExample({
  id: 'example-ode-to-joy',
  title: 'Ode to Joy (example)',
  tempo: 100,
  key: 'C major',
  bars: [
    'E4 E4 F4 G4', 'G4 F4 E4 D4', 'C4 C4 D4 E4', 'E4:1.5 D4:0.5 D4:2',
    'E4 E4 F4 G4', 'G4 F4 E4 D4', 'C4 C4 D4 E4', 'D4:1.5 C4:0.5 C4:2',
    'D4 D4 E4 C4', 'D4 E4:0.5 F4:0.5 E4 C4', 'D4 E4:0.5 F4:0.5 E4 D4', 'C4 D4 G3:2',
    'E4 E4 F4 G4', 'G4 F4 E4 D4', 'C4 C4 D4 E4', 'D4:1.5 C4:0.5 C4:2',
  ],
})

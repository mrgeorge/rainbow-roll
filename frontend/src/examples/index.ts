// Built-in examples shown as chips under the input bar, simplest first. All public domain.
import type { Score } from '../types'
import { majorGeneral } from './majorGeneral'
import { odeToJoy } from './odeToJoy'
import { twinkle } from './twinkle'

export const EXAMPLES: { label: string; score: Score }[] = [
  { label: 'Twinkle Twinkle', score: twinkle },
  { label: 'Ode to Joy', score: odeToJoy },
  { label: 'Modern Major-General', score: majorGeneral },
]

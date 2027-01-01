import type { ModelAnimation } from './animation-data.ts'

// The portable contract records speed zero while paused. Resume intent is
// transient and must be released with the corresponding history snapshot.
export const heldRates = new WeakMap<ModelAnimation, number>()

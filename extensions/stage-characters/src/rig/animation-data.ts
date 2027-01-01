/** Scene data only. Clip identity is the original glTF animations array index. */
export interface ModelAnimation {
  clip: number
  enabled: boolean
  loop: boolean
  rate: number
  phaseMs: number
}

export interface ModelClip {
  index: number
  name: string
  durationMs: number
  loop: boolean
}

export const MAX_MODEL_PHASE_MS = 86_400_000
const fields = ['clip', 'enabled', 'loop', 'rate', 'phaseMs']

export function validateModelAnimation(value: unknown, clips?: readonly ModelClip[]): asserts value is ModelAnimation {
  const a = value as ModelAnimation
  if (!a || typeof a !== 'object' || Array.isArray(a) ||
    Object.keys(a).length !== fields.length || !fields.every(key => Object.hasOwn(a, key)) ||
    !Number.isSafeInteger(a.clip) || a.clip < 0 ||
    typeof a.enabled !== 'boolean' || typeof a.loop !== 'boolean' ||
    !Number.isFinite(a.rate) || Math.abs(a.rate) > 8 ||
    !Number.isFinite(a.phaseMs) || Math.abs(a.phaseMs) > MAX_MODEL_PHASE_MS)
    throw Error('Invalid model animation settings')
  if (clips && !clips.some(clip => clip.index === a.clip)) throw Error('Unknown model animation clip')
}

export function modelTimeMs(animation: ModelAnimation, durationMs: number, timeMs: number) {
  const t = timeMs * animation.rate + animation.phaseMs
  if (!Number.isFinite(t) || !Number.isFinite(durationMs) || durationMs < 0) throw Error('Invalid model animation time')
  if (!durationMs) return 0
  if (!animation.loop) return Math.max(0, Math.min(durationMs, t))
  // Decimal cycles can otherwise return a remainder just short of a full loop.
  if (Math.abs(t - Math.round(t / durationMs) * durationMs) <= Number.EPSILON * Math.abs(t)) return 0
  const remainder = t % durationMs
  return remainder < 0 ? (remainder + durationMs) % durationMs : remainder
}


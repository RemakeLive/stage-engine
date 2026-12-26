import type { Motion, MotionValue } from './types.ts'

type Pose = Record<string, MotionValue>
const neutral: Record<string, number> = { opacity: 1, scale: 1, scaleX: 1, scaleY: 1, draw: 1 }

const entrances = {
  fade: () => ({ opacity: 0 }),
  rise: k => ({ y: 46 * k, opacity: 0 }),
  drop: k => ({ y: -46 * k, opacity: 0 }),
  left: k => ({ x: -46 * k, opacity: 0 }),
  right: k => ({ x: 46 * k, opacity: 0 }),
  zoom: k => ({ scale: Math.max(0, 1 - 0.45 * k), opacity: 0 }),
  spin: k => ({ rotate: -115 * k, scale: Math.max(0, 1 - 0.4 * k), opacity: 0 }),
  flip: k => ({ rotateY: 88 * k, opacity: 0 }),
  blur: k => ({ blur: 14 * k, opacity: 0 }),
  draw: () => ({ draw: 0 }),
  wipe: () => ({ clipPath: 'inset(0% 100% 0% 0%)' }),
} satisfies Record<string, (strength: number) => Pose>

const emphases = {
  pulse: k => ({ scale: [1, 1 + 0.18 * k, 1] }),
  shake: k => ({ x: [0, 18 * k, -18 * k, 0] }),
  swing: k => ({ rotate: [0, 28 * k, -28 * k, 0] }),
  float: k => ({ y: [0, -17 * k, 0] }),
  blink: k => ({ opacity: [1, Math.max(0, 1 - k), 1] }),
  burst: k => ({ radial: [0, 60 * k], scale: [1, 0.15], opacity: [0, 1, 0] }),
} satisfies Record<string, (strength: number) => Record<string, MotionValue[]>>

export type Entrance = keyof typeof entrances
export type Emphasis = keyof typeof emphases
export const entranceNames = Object.keys(entrances) as Entrance[]
export const emphasisNames = Object.keys(emphases) as Emphasis[]
export type EffectOptions = Partial<Omit<Motion, 'properties'>> & { strength?: number }

function transition(name: Entrance, leaving: boolean, { strength = 1, ...options }: EffectOptions): Motion {
  const pose: Pose = entrances[name](strength)
  return {
    duration: leaving ? 350 : 700,
    ease: leaving ? 'inCubic' : 'outExpo',
    at: leaving ? 'end' : 'start',
    ...options,
    properties: Object.fromEntries(Object.entries(pose).map(([key, value]) => {
      const rest = key === 'clipPath' ? 'inset(0% 0% 0% 0%)' : (neutral[key] ?? 0)
      return [key, leaving ? [rest, value] : [value, rest]]
    })),
  }
}

/** Shortcuts that return plain motions. Any project can define its own functions in the same way. */
export const enter = (effect: Entrance, options: EffectOptions = {}) => transition(effect, false, options)
export const exit = (effect: Entrance, options: EffectOptions = {}) => transition(effect, true, options)
export function emphasize(effect: Emphasis, { strength = 1, ...options }: EffectOptions = {}): Motion {
  return { duration: 700, ease: effect === 'burst' ? 'outExpo' : 'inOutSine', ...options, properties: emphases[effect](strength) }
}

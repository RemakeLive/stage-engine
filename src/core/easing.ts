export type Easing = (progress: number) => number
export const DEFAULT_MOTION_EASING = 'outCubic'

const bounceOut: Easing = t => {
  if (t < 1 / 2.75) return 7.5625 * t * t
  if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75
  if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375
  return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375
}

const power = (exponent: number): Easing => t => t ** exponent
const accelerations: Record<string, Easing> = {
  Quad: power(2),
  Cubic: power(3),
  Quart: power(4),
  Quint: power(5),
  Sine: t => 1 - Math.cos((t * Math.PI) / 2),
  Expo: t => (t === 0 ? 0 : 2 ** (10 * t - 10)),
  Circ: t => 1 - Math.sqrt(1 - t * t),
  Back: t => 2.70158 * t ** 3 - 1.70158 * t * t,
  Elastic: t => (t === 0 || t === 1 ? t : -(2 ** (10 * t - 10)) * Math.sin((t * 10 - 10.75) * ((2 * Math.PI) / 3))),
  Bounce: t => 1 - bounceOut(1 - t),
}

const named = new Map<string, Easing>([['linear', t => t]])
for (const [name, accelerate] of Object.entries(accelerations)) {
  named.set('in' + name, accelerate)
  named.set('out' + name, t => 1 - accelerate(1 - t))
  named.set('inOut' + name, t => (t < 0.5 ? accelerate(2 * t) / 2 : 1 - accelerate(2 - 2 * t) / 2))
}

export const easings: readonly string[] = [...named.keys()]

function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  const curve = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  return x => {
    let low = 0
    let high = 1
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2
      if (curve(x1, x2, middle) < x) low = middle
      else high = middle
    }
    return curve(y1, y2, (low + high) / 2)
  }
}

/** Damped spring that settles on 1 at the end of the motion. `bounce` goes from 0 to 1. */
function spring(bounce: number): Easing {
  const damping = 9 - 5 * bounce
  const frequency = 6 + 16 * bounce
  return t => 1 - Math.exp(-damping * t) * (Math.cos(frequency * t) + (damping / frequency) * Math.sin(frequency * t)) * (1 - t)
}

/** Resolves a name, `cubic-bezier(a,b,c,d)`, `steps(n)` or `spring(bounce)`. */
export function parseEasing(source: string): Easing | undefined {
  const known = named.get(source)
  if (known) return known
  const call = /^(cubic-bezier|steps|spring)\(([^()]*)\)$/.exec(source)
  if (!call) return
  const values = call[2]!.split(',').map(part => (part.trim() === '' ? NaN : Number(part)))
  if (!values.every(Number.isFinite)) return
  const [a = 0, b = 0, c = 0, d = 0] = values
  let easing: Easing | undefined
  if (call[1] === 'cubic-bezier' && values.length === 4 && a >= 0 && a <= 1 && c >= 0 && c <= 1) easing = cubicBezier(a, b, c, d)
  if (call[1] === 'steps' && values.length === 1 && Number.isInteger(a) && a > 0) easing = t => Math.floor(t * a) / a
  if (call[1] === 'spring' && values.length === 1 && a >= 0 && a <= 1) easing = spring(a)
  return easing && (t => (t <= 0 ? 0 : t >= 1 ? 1 : easing(t)))
}

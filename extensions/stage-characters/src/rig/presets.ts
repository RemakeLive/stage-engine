import type { Joint, Pose, Vec3 } from './pose.ts'

export type PresetName = 'idle' | 'walk' | 'run' | 'sneak' | 'jump' | 'flip' | 'climb' | 'swim' | 'fly' | 'sit' | 'wave' | 'clap' | 'point' | 'cheer' | 'dance' | 'punch' | 'sword' | 'kick' | 'hurt' | 'death' | 'amaze' | 'cower'

const { sin, cos, PI, max, min, abs } = Math
const TAU = PI * 2
const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v))
const smooth = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); }

type Angles = Partial<Record<Joint, Vec3>>
function keyed(keys: Array<[number, Angles]>) {
  return (t: number): Angles => {
    let i = 0
    while (i < keys.length - 2 && t >= keys[i + 1]![0]) i++
    const [t0, a] = keys[i]!, [t1, b] = keys[i + 1]!, w = smooth((t - t0) / (t1 - t0))
    const out: Angles = {}
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)] as Joint[])) {
      const p = a[k] ?? [0, 0, 0], q = b[k] ?? [0, 0, 0]
      out[k] = p.map((v, n) => v + (q[n]! - v) * w) as Vec3
    }
    return out
  }
}
const air = (t: number, a: number, b: number, h: number) => { const u = (t - a) / (b - a); return u <= 0 || u >= 1 ? 0 : 4 * h * u * (1 - u); }

const rest: Angles = { armR: [0.05, 0, 0.09], armL: [0.05, 0, -0.09], foreR: [0.15, 0, 0], foreL: [0.15, 0, 0] }
const crouch: Angles = { torso: [-0.45, 0, 0], head: [0.3, 0, 0], legR: [0.85, 0, 0], legL: [0.85, 0, 0], shinR: [-1.45, 0, 0], shinL: [-1.45, 0, 0], armR: [-0.7, 0, 0.15], armL: [-0.7, 0, -0.15] }
const guard: Angles = { torso: [-0.1, 0.25, 0], armR: [0.75, 0.15, 0.1], foreR: [1.3, 0, 0], armL: [0.9, 0, -0.15], foreL: [1.1, 0, 0], legL: [0.35, 0, 0], shinL: [-0.3, 0, 0], legR: [-0.25, 0, 0.05], shinR: [-0.3, 0, 0], head: [0.05, -0.2, 0] }
const swordReady: Angles = { torso: [-0.05, -0.3, 0], armR: [2.75, 0, 0.25], foreR: [0.6, 0, 0], armL: [0.7, -0.2, -0.2], foreL: [0.7, 0, 0], legL: [0.4, 0, 0], shinL: [-0.3, 0, 0], legR: [-0.35, 0, 0], shinR: [-0.2, 0, 0] }

const jumpKeys = keyed([
  [0, rest], [0.25, crouch],
  [0.42, { armR: [2.7, 0, 0.25], armL: [2.7, 0, -0.25], legR: [-0.15, 0, 0], legL: [-0.15, 0, 0], shinR: [-0.2, 0, 0], shinL: [-0.2, 0, 0] }],
  [0.65, { armR: [1.8, 0, 0.6], armL: [1.8, 0, -0.6], legR: [0.7, 0, 0], legL: [0.2, 0, 0], shinR: [-1.1, 0, 0], shinL: [-0.9, 0, 0] }],
  [0.9, { armR: [0.8, 0, 0.5], armL: [0.8, 0, -0.5], legR: [0.2, 0, 0], legL: [0.2, 0, 0], shinR: [-0.2, 0, 0], shinL: [-0.2, 0, 0] }],
  [1.05, crouch], [1.4, rest],
])
const tuck: Angles = { armR: [1.1, 0, 0.1], armL: [1.1, 0, -0.1], foreR: [1.0, 0, 0], foreL: [1.0, 0, 0], legR: [1.7, 0, 0], legL: [1.7, 0, 0], shinR: [-2.0, 0, 0], shinL: [-2.0, 0, 0], torso: [-0.4, 0, 0] }
const flipKeys = keyed([[0, rest], [0.28, crouch], [0.42, { armR: [2.9, 0, 0.1], armL: [2.9, 0, -0.1] }], [0.62, tuck], [0.9, tuck], [1.08, { armR: [0.8, 0, 0.4], armL: [0.8, 0, -0.4], legR: [0.2, 0, 0], legL: [0.2, 0, 0] }], [1.22, crouch], [1.6, rest]])
const punchKeys = keyed([
  [0, guard],
  [0.16, { ...guard, torso: [-0.15, 0.7, 0], armR: [1.55, 0.05, 0], foreR: [0, 0, 0], head: [0.05, -0.6, 0] }],
  [0.4, guard],
  [0.56, { ...guard, torso: [-0.15, -0.5, 0], armL: [1.55, 0, 0], foreL: [0, 0, 0], head: [0.05, 0.4, 0] }],
  [0.9, guard],
])
const swordKeys = keyed([
  [0, swordReady],
  [0.22, { ...swordReady, torso: [0.12, -0.5, 0], armR: [3.05, 0, 0.35] }],
  [0.38, { ...swordReady, torso: [-0.4, 0.55, 0], armR: [0.55, 0.5, 0], foreR: [0.1, 0, 0], armL: [-0.5, 0, -0.4], legL: [0.65, 0, 0], shinL: [-0.65, 0, 0], legR: [-0.55, 0, 0] }],
  [0.55, { ...swordReady, torso: [-0.4, 0.6, 0], armR: [0.4, 0.55, 0], foreR: [0.1, 0, 0], armL: [-0.5, 0, -0.4], legL: [0.65, 0, 0], shinL: [-0.65, 0, 0], legR: [-0.55, 0, 0] }],
  [1, swordReady],
])
const kickKeys = keyed([
  [0, guard],
  [0.2, { ...guard, legR: [1.3, 0, 0], shinR: [-1.8, 0, 0], legL: [0, 0, 0], shinL: [-0.1, 0, 0] }],
  [0.36, { ...guard, torso: [0.35, 0.2, 0], legR: [1.65, 0, 0], shinR: [0, 0, 0], legL: [0, 0, 0], shinL: [-0.1, 0, 0], armR: [-0.4, 0, 0.5], foreR: [0.5, 0, 0] }],
  [0.48, { ...guard, torso: [0.35, 0.2, 0], legR: [1.6, 0, 0], shinR: [0, 0, 0], legL: [0, 0, 0], shinL: [-0.1, 0, 0], armR: [-0.4, 0, 0.5], foreR: [0.5, 0, 0] }],
  [1, guard],
])
const deathKeys = keyed([
  [0, rest],
  [0.2, { torso: [0.35, 0, 0], head: [0.4, 0, 0], armR: [0.9, 0, 0.5], armL: [0.9, 0, -0.5], shinR: [-0.3, 0, 0], shinL: [-0.3, 0, 0] }],
  [0.75, { armR: [0.2, 0, 1.3], armL: [0.2, 0, -1.3], legR: [0.1, 0, 0.2], legL: [0, 0, -0.2], root: [PI / 2, 0, 0] }],
  [1.4, { armR: [0, 0, 1.1], armL: [0, 0, -1.1], legR: [0, 0, 0.2], legL: [0, 0, -0.2], root: [PI / 2, 0, 0] }],
])

const gait = (p: number, o: Record<'leg' | 'lift' | 'knee' | 'flex' | 'arm' | 'armLift' | 'elbow' | 'lean' | 'twist', number>): Angles => {
  const s = sin(TAU * p), c = cos(TAU * p)
  return {
    legR: [o.lift + o.leg * s, 0, 0], legL: [o.lift - o.leg * s, 0, 0],
    shinR: [-(o.knee + o.flex * max(0, c)), 0, 0], shinL: [-(o.knee + o.flex * max(0, -c)), 0, 0],
    armR: [o.armLift - o.arm * s, 0, 0.08], armL: [o.armLift + o.arm * s, 0, -0.08],
    foreR: [o.elbow, 0, 0], foreL: [o.elbow, 0, 0],
    torso: [-o.lean, o.twist * s, 0], head: [o.lean * 0.8, -o.twist * s, 0],
  }
}


type Motion = Angles & { y?: number }
interface Extra { speed?: number; prop?: 'sword' }
export interface Preset extends Extra { label: string; group: string; duration: number; loop: boolean; pose: (seconds: number, reach?: number) => Pose }
const P = (label: string, group: string, seconds: number, loop: boolean, motion: (t: number, reach?: number) => Motion, extra: Extra = {}): Preset => ({
  label, group, duration: seconds * 1000, loop, ...extra,
  pose(t, reach) { const { y = 0, ...joints } = motion(t, reach); return { joints, move: [0, y, 0] }; },
})

/** `reach` is the arm yaw that closes the hands on a body. Only gestures with contact use it. */
export const presets = {
  idle: P('Reposo', 'Básicos', 3, true, (t) => { const b = sin(TAU * t / 3); return { ...rest, torso: [0.015 * b, 0, 0], armR: [0.05, 0, 0.1 + 0.03 * b], armL: [0.05, 0, -0.1 - 0.03 * b], head: [0.03 * b, 0.12 * sin(TAU * t / 3 + 1), 0] }; }),
  walk: P('Caminar', 'Básicos', 1, true, (t) => gait(t, { leg: 0.55, lift: 0.05, knee: 0.1, flex: 0.6, arm: 0.5, armLift: 0, elbow: 0.3, lean: 0.04, twist: 0.1 }), { speed: 4.2 }),
  run: P('Correr', 'Básicos', 0.6, true, (t) => ({ ...gait(t / 0.6, { leg: 0.95, lift: 0.15, knee: 0.3, flex: 1.2, arm: 0.95, armLift: 0.1, elbow: 1.4, lean: 0.25, twist: 0.18 }), y: 0.22 * sin(TAU * t / 0.6) ** 2 }), { speed: 10.7 }),
  sneak: P('Sigilo', 'Básicos', 1.4, true, (t) => gait(t / 1.4, { leg: 0.32, lift: 0.5, knee: 0.75, flex: 0.35, arm: 0.2, armLift: 0.55, elbow: 0.8, lean: 0.55, twist: 0.05 }), { speed: 1.75 }),
  jump: P('Saltar', 'Básicos', 1.4, false, (t) => ({ ...jumpKeys(t), y: air(t, 0.33, 0.97, 1.7) })),
  flip: P('Mortal atrás', 'Acrobacia', 1.6, false, (t) => ({ ...flipKeys(t), y: air(t, 0.36, 1.14, 2.6), root: [TAU * smooth((t - 0.38) / 0.72), 0, 0] })),
  climb: P('Escalar', 'Acrobacia', 1, true, (t) => { const s = sin(TAU * t); return { armR: [2.45 + 0.45 * s, 0, 0.05], armL: [2.45 - 0.45 * s, 0, -0.05], foreR: [0.35 - 0.3 * s, 0, 0], foreL: [0.35 + 0.3 * s, 0, 0], legR: [0.75 - 0.5 * s, 0, 0], legL: [0.75 + 0.5 * s, 0, 0], shinR: [-1.1 + 0.5 * s, 0, 0], shinL: [-1.1 - 0.5 * s, 0, 0], torso: [0, 0.08 * s, 0], head: [0.35, 0, 0], y: 0.6 }; }),
  swim: P('Nadar', 'Acrobacia', 1.2, true, (t) => { const a = TAU * t / 1.2, k = sin(a * 3); return { armR: [PI - a, 0, 0.12], armL: [-a, 0, -0.12], legR: [0.35 * k, 0, 0], legL: [-0.35 * k, 0, 0], shinR: [-0.2, 0, 0], shinL: [-0.2, 0, 0], torso: [0, 0.25 * sin(a), 0], head: [0.7, 0, 0], root: [-1.4, 0, 0], y: 0.9 }; }),
  fly: P('Volar', 'Acrobacia', 2, true, (t) => { const b = sin(TAU * t / 2); return { armR: [3.0, 0, 0.05], armL: [-0.15, 0, -0.2], legR: [-0.12 + 0.05 * b, 0, 0.05], legL: [0.12 - 0.05 * b, 0, -0.05], shinL: [-0.35, 0, 0], head: [0.8, 0, 0], root: [-1.15, 0, 0.1 * b], y: 1.5 + 0.2 * b }; }),
  sit: P('Sentarse', 'Acrobacia', 1.2, false, (t) => { const w = smooth(t / 0.6), v = (a: Vec3) => a.map((x) => x * w) as Vec3; return { legR: v([1.5, 0, 0.12]), legL: v([1.5, 0, -0.12]), shinR: v([-0.05, 0, 0]), shinL: v([-0.05, 0, 0]), torso: v([0.12, 0, 0]), armR: v([-0.45, 0, 0.3]), armL: v([-0.45, 0, -0.3]), head: v([-0.05, 0, 0]) }; }),
  wave: P('Saludar', 'Gestos', 0.8, true, (t) => { const s = sin(TAU * t / 0.8); return { ...rest, armR: [0.1, 0, 0.45 + 0.08 * s], foreR: [0, 0, 1.5 + 0.4 * s], torso: [0, 0, -0.05], head: [0.05, -0.15, 0.06] }; }),
  clap: P('Aplaudir', 'Gestos', 0.5, true, (t, reach = 0.42) => { const c = 0.5 + 0.5 * cos(TAU * t / 0.5), y = reach - 0.32 * (1 - c); return { armR: [1.15, y, 0], armL: [1.15, -y, 0], foreR: [0.35, 0.12 * c, 0], foreL: [0.35, -0.12 * c, 0], head: [-0.05 * c, 0, 0] }; }),
  point: P('Señalar', 'Gestos', 1.2, false, (t) => { const w = smooth(t / 0.35), v = (a: Vec3) => a.map((x) => x * w) as Vec3; return { armR: v([1.6, -0.1, 0]), armL: v([-0.3, 0, -0.75]), foreL: v([1.5, 0, 0]), torso: v([0, 0.3, 0]), head: v([0.05, -0.25, 0]), legR: v([-0.15, 0, 0.1]), legL: v([0.15, 0, -0.1]) }; }),
  cheer: P('Celebrar', 'Gestos', 0.6, true, (t) => { const s = abs(sin(PI * t / 0.6)), c = 1 - s; return { armR: [2.95, 0, 0.35 - 0.2 * s], armL: [2.95, 0, -0.35 + 0.2 * s], foreR: [0.7 * c, 0, 0], foreL: [0.7 * c, 0, 0], legR: [0.35 * c, 0, 0.05], legL: [0.35 * c, 0, -0.05], shinR: [-0.7 * c, 0, 0], shinL: [-0.7 * c, 0, 0], head: [0.25, 0, 0], y: 0.55 * s }; }),
  dance: P('Bailar', 'Gestos', 1.6, true, (t) => { const a = TAU * t / 0.8, s = sin(a), h = sin(a / 2), b = 0.5 - 0.5 * cos(a * 2); return { armR: [1.2 + 0.9 * s, 0, 0.5 + 0.3 * h], armL: [1.2 - 0.9 * s, 0, -0.5 + 0.3 * h], foreR: [1.1, 0, 0], foreL: [1.1, 0, 0], legR: [0.25 + 0.45 * max(0, s), 0, 0.12], legL: [0.25 + 0.45 * max(0, -s), 0, -0.12], shinR: [-0.45 - 0.8 * max(0, s), 0, 0], shinL: [-0.45 - 0.8 * max(0, -s), 0, 0], torso: [-0.08 - 0.1 * b, 0.3 * s, 0.14 * h], head: [0.12 * b, -0.2 * s, -0.12 * h], root: [0, 0.35 * h, 0.06 * h] }; }),
  punch: P('Puñetazos', 'Combate', 0.9, true, punchKeys),
  sword: P('Espadazo', 'Combate', 1, true, swordKeys, { prop: 'sword' }),
  kick: P('Patada', 'Combate', 1, true, kickKeys),
  hurt: P('Recibir golpe', 'Combate', 0.8, false, (t) => { const d = smooth(t / 0.08) * Math.exp(-4 * max(0, t - 0.08)) * smooth((0.8 - t) / 0.2), v = (a: Vec3, b?: Vec3) => a.map((x, i) => x * d + (b?.[i] ?? 0) * (1 - d)) as Vec3; return { torso: v([0.55, 0.25, 0]), head: v([0.5, 0, 0.2]), armR: v([1.1, 0, 0.7], rest.armR), armL: v([0.9, 0, -0.7], rest.armL), foreR: v([0.6, 0, 0], rest.foreR), foreL: v([0.6, 0, 0], rest.foreL), legR: v([-0.55, 0, 0]), legL: v([0.35, 0, 0]), shinR: v([-0.3, 0, 0]), shinL: v([-0.2, 0, 0]), root: v([0.12, 0, 0]) }; }),
  death: P('Caer derrotado', 'Combate', 1.4, false, deathKeys),
  amaze: P('Asombro', 'Gestos', 2.1, true, (t) => {
    // Ease in, hold the awe, then a soft breath — not a snap to arms-up.
    const enter = smooth(min(1, t / 0.55))
    const breath = sin(TAU * t / 2.1)
    const hold = 0.85 + 0.15 * smooth(min(1, max(0, t - 0.55) / 0.35))
    const w = enter * hold
    const v = (a: Vec3) => a.map(x => x * w) as Vec3
    return {
      head: v([0.62 + 0.04 * breath, 0.08 * breath, 0]),
      torso: v([-0.18 + 0.03 * breath, 0.12, 0]),
      armR: v([2.65, 0.08, 0.62]), armL: v([2.65, -0.08, -0.62]),
      foreR: v([0.95, 0, 0]), foreL: v([0.95, 0, 0]),
      legR: v([-0.18, 0, 0.1]), legL: v([0.12, 0, -0.1]),
      shinR: v([-0.18, 0, 0]), shinL: v([-0.22, 0, 0]),
      y: -0.05 * w + 0.015 * breath,
    }
  }),
  cower: P('Encogerse', 'Gestos', 1.8, true, (t) => {
    const enter = smooth(min(1, t / 0.45))
    const shiver = sin(TAU * t * 2.6) * 0.035 * enter
    const deepen = 0.75 + 0.25 * smooth(min(1, max(0, t - 0.4) / 0.5))
    const w = enter * deepen
    const v = (a: Vec3) => a.map(x => x * w) as Vec3
    return {
      torso: v([-0.78 + shiver, 0.18, 0.04 * shiver]),
      head: v([0.62, shiver * 2.2, 0.1]),
      armR: v([1.65, 0.28, 0.55]), armL: v([1.65, -0.28, -0.55]),
      foreR: v([1.45, 0, 0]), foreL: v([1.45, 0, 0]),
      legR: v([1.12, 0, 0.14]), legL: v([1.12, 0, -0.14]),
      shinR: v([-1.62, 0, 0]), shinL: v([-1.62, 0, 0]),
      y: -0.42 * w,
    }
  }),
} satisfies Record<string, Preset> as Record<PresetName, Preset>

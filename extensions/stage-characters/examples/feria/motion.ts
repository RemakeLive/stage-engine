import type { SceneObject, TransformKey } from '../../src/rig/compositor.ts'
type Vec = [number, number, number]
type Pose = { joints: Record<string, Vec>; move: Vec }
export type Recipe = SceneObject & {
  drop?: [number, number[]?, number?]
  flame?: number
  smoke?: number
  bursts?: [number, number, number][]
  track?: [number, Vec, Vec, Vec, 'hold'?][]
}

function key(
  o: SceneObject,
  at: number,
  y = 0,
  s = 1,
  rotation = o.rotation!,
  x = 0,
  hold = false,
): TransformKey {
  const [a, b, c] = o.position
  return {
    at,
    position: [a + x, b + y, c],
    scale: o.scale!.map((n) => Math.max(0.001, n * s)) as Vec,
    rotation,
    interpolation: hold ? 'hold' : 'linear',
  }
}

// Mill blocks use shorter offsets. Keep the original landing times in ms.
export function drop(o: SceneObject, at: number, offsets = [-182, -85, 0, 43, 96], height = 0.82) {
  return [
    key(o, 0, -70, 1, o.rotation, 0, true),
    key(o, at + offsets[0]!, height, 0.74),
    key(o, at + offsets[1]!, height * 0.75, 0.97),
    key(o, at),
    key(o, at + offsets[3]!, 0.045),
    key(o, at + offsets[4]!),
  ]
}
export function animate({ drop: landing, flame, smoke, bursts, track, ...object }: Recipe): SceneObject {
  if (landing) object.keys = drop(object, ...landing)
  if (track)
    object.keys = track.map(([at, position, scale, rotation, easing]) => ({
      at,
      position,
      scale,
      rotation,
      interpolation: easing ?? 'linear',
    }))
  if (flame !== undefined) {
    object.keys = [key(object, 0, -70, 1, object.rotation, 0, true)]
    for (let n = 0; n < 204; n++)
      object.keys.push(
        key(
          object,
          24940 + 99 * n + flame * 20,
          0.09 * Math.sin(n + flame),
          0.91 + 0.29 * Math.cos(3 * flame + n * 1.41),
        ),
      )
  }
  if (smoke !== undefined) {
    object.keys = [key(object, 0, -70, 1, object.rotation, 0, true)]
    for (let n = 0; n < 8; n++) {
      const t = 25111 + smoke * 301 + n * 2200
      object.keys.push(
        key(object, t, 0, 0.25),
        key(object, t + 822, 1.16, 1.27, [23, 27, 35], 0.34),
        key(object, t + 2015, 2.78, 0.021, [78, 145, 45], 1.16),
      )
    }
  }
  if (bursts) {
    object.keys = [key(object, 0, -69, 1, object.rotation, 0, true)]
    for (const [t, high, low] of bursts) {
      const arc = (at: number, y: number, scale: number, rot: Vec, dx: number) => {
        const frame = key(object, at, 0, scale, rot, dx)
        frame.position[1] = y
        return frame
      }
      object.keys.push(
        key(object, t, 0, 0.1, object.rotation, 0.2),
        arc(t + 308, high, 1, [127, 81, 42], 0.38),
        arc(t + 697, low, 0.92, [249, 124, 183], 0.52),
        key(object, t + 1016, 0, 0.005, [313, 208, 292], 0.79),
        key(object, t + 1037, -69, 1, object.rotation, 0, true),
      )
    }
  }
  return object
}

function pose(
  armR: number,
  armL: number,
  reachR: number,
  reachL: number,
  legR: number,
  legL: number,
  kneeR: number,
  kneeL: number,
  widthR: number,
  widthL: number,
  bank = 0,
  turn = 0,
  tilt = 0,
  height = 0,
  swing = 0,
  elbow = 0,
): Pose {
  return {
    joints: {
      root: [0, turn, bank],
      torso: [tilt, turn * 0.4, -bank * 0.42],
      head: [-tilt * 0.7, -turn * 0.64, -bank * 0.35],
      armR: [armR, 0, reachR],
      armL: [armL, 0, -reachL],
      foreR: [elbow, 0, 0],
      foreL: [elbow, 0, 0],
      legR: [legR, 0, widthR],
      legL: [legL, 0, -widthL],
      shinR: [-kneeR, 0, 0],
      shinL: [-kneeL, 0, 0],
    },
    move: [swing, height, 0],
  }
}
function mirror(source: Pose) {
  const result = structuredClone(source)
  for (const [name, [x, y, z]] of Object.entries(source.joints)) {
    const other = name.replace(/[RL]$/, (c) => (c === 'R' ? 'L' : 'R'))
    result.joints[other] = [x, -y, -z]
  }
  result.move[0] *= -1
  return result
}
const prep = pose(-0.64, -0.6, 0.38, 0.38, 0.57, 0.57, 0.97, 0.96, 0.19, 0.18, 0, 0.03, -0.29)
const clamp = pose(
  0.67,
  0.66,
  0.23,
  0.25,
  0.48,
  0.37,
  0.64,
  0.56,
  0.09,
  0.17,
  0.1,
  -0.13,
  -0.09,
  0,
  0,
  0.77,
)
const cross = pose(
  1.14,
  0.25,
  -0.54,
  1.33,
  0.52,
  -0.17,
  0.55,
  0.09,
  -0.41,
  0.12,
  -0.16,
  0.45,
  -0.18,
  0,
  0.33,
  0.27,
)
const kick = pose(
  -0.33,
  1.52,
  1.43,
  0.68,
  1.44,
  0.14,
  0.23,
  0.22,
  0.18,
  0.08,
  0.23,
  -0.19,
  0.1,
  0.12,
  0.16,
)
const air = pose(0.32, -0.27, 2.4, 2.18, 0.63, 0.97, 1.47, 0.44, 0.88, 0.42, -0.24, 0.22, -0.16, 1.63)
const strike = pose(
  0.1,
  1.13,
  2.54,
  0.4,
  0.19,
  0.65,
  0.33,
  0.74,
  0.56,
  0.32,
  0.27,
  0.43,
  -0.21,
  0,
  0.2,
  0.29,
)
const side = pose(
  0.29,
  0.57,
  1.46,
  1.42,
  0.58,
  0.35,
  0.66,
  0.13,
  0.38,
  0.93,
  -0.28,
  -0.32,
  -0.24,
  0,
  -0.2,
)
const turn = pose(
  1.03,
  1.13,
  -0.4,
  -0.4,
  0.92,
  -0.25,
  1.64,
  0.15,
  0.01,
  0.19,
  0.03,
  0.1,
  0.02,
  0.32,
  0.05,
  0.73,
)
const victory = pose(0.14, 0.16, 2.52, 2.58, 0.35, 0.12, 0.45, 0.2, 0.53, 0.43, 0.0, 0.08, 0.06)
const lean = pose(
  0.43,
  -0.26,
  1.39,
  0.64,
  0.95,
  0.1,
  1.14,
  0.41,
  0.41,
  0.56,
  0.55,
  -0.25,
  -0.36,
  0,
  0.32,
  0.59,
)

export function dances(index: number) {
  const sign = [0, -1, 1, -2, 2][index]!
  const front = Math.abs(sign) === 1
  function clip(sequence: Pose[]) {
    const keys = sequence.flatMap((hero, j) =>
      [0, 97, 252, 396, 534, 683, 805].map((offset) => {
        let stance = structuredClone(
          offset === 0 || offset === 805 ? prep : offset === 97 || offset === 683 ? clamp : hero,
        )
        if (offset === 252 || offset === 534) stance.move[1] *= 0.54
        if (offset === 534) stance.joints.head![0] -= 0.22
        if (offset === 396) stance.joints.head![0] += 0.12
        if (sign > 0 || sign === -2) stance = mirror(stance)
        return { at: Math.round((j * 2500) / 3) + offset, pose: stance }
      }),
    )
    return { duration: Math.round((sequence.length * 2500) / 3), loop: false, keys }
  }
  return {
    'tres-golpes': clip([index ? lean : cross, air, strike]),
    'gran-final': clip([
      kick,
      index ? (front ? strike : lean) : side,
      turn,
      air,
      index ? (front ? lean : victory) : mirror(strike),
      index ? (front ? side : strike) : victory,
    ]),
  }
}

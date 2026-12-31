import * as THREE from 'three'

/**
 * Rotations are radians in Roblox character axes, applied Y, X, Z. Limbs swing forward on +X, elbows bend on +X and
 * knees on -X. Outward is +Z for the right arm and -Z for the left arm.
 */
export const joints = ['root', 'torso', 'head', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'legR', 'shinR', 'footR', 'legL', 'shinL', 'footL'] as const
export type Joint = typeof joints[number]
export type Limb = 'armR' | 'armL' | 'legR' | 'legL'
export type Vec3 = [number, number, number]

export interface Pose {
  joints?: Partial<Record<Joint, Vec3>>
  /** Hip offset from its place above the ground. `y` is the clearance between the lowest point and the floor. */
  move?: Vec3
  /** Hands or feet held at a place of the character's own space while the rest of the body moves. */
  pins?: Partial<Record<Limb, Vec3>>
}

export const parents: Record<Joint, Joint | null> = {
  root: null, torso: 'root', head: 'torso',
  armR: 'torso', foreR: 'armR', handR: 'foreR', armL: 'torso', foreL: 'armL', handL: 'foreL',
  legR: 'root', shinR: 'legR', footR: 'shinR', legL: 'root', shinL: 'legL', footL: 'shinL',
}
export const chains: Record<Limb, { lower: Joint; end: Joint; bend: 1 | -1 }> = {
  armR: { lower: 'foreR', end: 'handR', bend: 1 }, armL: { lower: 'foreL', end: 'handL', bend: 1 },
  legR: { lower: 'shinR', end: 'footR', bend: -1 }, legL: { lower: 'shinL', end: 'footL', bend: -1 },
}
export const limbs = Object.keys(chains) as Limb[]

const degrees = (x: [number, number], y: [number, number], z: [number, number]) => [x, y, z].map(range => range.map(value => value * Math.PI / 180)) as [[number, number], [number, number], [number, number]]
/** Ranges offered while posing by hand. Presets may go past them on purpose, for example in a swim stroke. */
export const limits: Record<Joint, ReturnType<typeof degrees>> = {
  root: degrees([-180, 180], [-180, 180], [-180, 180]), torso: degrees([-60, 45], [-60, 60], [-35, 35]), head: degrees([-55, 55], [-80, 80], [-35, 35]),
  armR: degrees([-180, 180], [-90, 90], [-45, 180]), armL: degrees([-180, 180], [-90, 90], [-180, 45]),
  foreR: degrees([0, 145], [-90, 90], [-120, 120]), foreL: degrees([0, 145], [-90, 90], [-120, 120]),
  handR: degrees([-70, 70], [-60, 60], [-35, 35]), handL: degrees([-70, 70], [-60, 60], [-35, 35]),
  legR: degrees([-60, 120], [-50, 50], [-25, 80]), legL: degrees([-60, 120], [-50, 50], [-80, 25]),
  shinR: degrees([-145, 0], [0, 0], [0, 0]), shinL: degrees([-145, 0], [0, 0], [0, 0]),
  footR: degrees([-50, 40], [-30, 30], [-20, 20]), footL: degrees([-50, 40], [-30, 30], [-20, 20]),
}
export const clampJoint = (joint: Joint, value: Vec3) => value.map((angle, axis) => Math.min(limits[joint][axis]![1], Math.max(limits[joint][axis]![0], angle))) as Vec3

const euler = new THREE.Euler()
export const toQuaternion = ([x, y, z]: Vec3 = [0, 0, 0]) => new THREE.Quaternion().setFromEuler(euler.set(x, y, z, 'YXZ'))
/** Two sets of angles give every rotation. This takes the one a joint can reach, such as an elbow bent past 90°. */
export function toAngles(q: THREE.Quaternion, joint: Joint): Vec3 {
  const { x, y, z } = euler.setFromQuaternion(q, 'YXZ')
  const wrap = (value: number) => value - Math.round(value / (2 * Math.PI)) * 2 * Math.PI
  const cost = (value: Vec3) => value.reduce((sum, angle, axis) => sum + Math.abs(angle - clampJoint(joint, value)[axis]!) * 100 + (axis ? Math.abs(angle) : 0), 0)
  const direct: Vec3 = [x, y, z], turned = [Math.PI - x, y + Math.PI, z + Math.PI].map(wrap) as Vec3
  return cost(turned) < cost(direct) ? turned : direct
}

/** A pose ready to blend: every joint has a rotation. */
export interface Frame { rotations: Record<Joint, THREE.Quaternion>; move: Vec3; pins: Partial<Record<Limb, Vec3>> }

export const toFrame = (pose: Pose): Frame => ({
  rotations: Object.fromEntries(joints.map(joint => [joint, toQuaternion(pose.joints?.[joint])])) as Frame['rotations'],
  move: [...(pose.move ?? [0, 0, 0])], pins: Object.fromEntries(Object.entries(pose.pins ?? {}).map(([limb, point]) => [limb, [...point]])),
})

const lerp = (a: Vec3, b: Vec3, amount: number) => a.map((value, i) => value + (b[i]! - value) * amount) as Vec3

/** A pin survives a blend only when both sides hold that hand or foot. */
export function mix(a: Frame, b: Frame, amount: number): Frame {
  const pins: Frame['pins'] = {}
  for (const limb of limbs) {
    const from = a.pins[limb], to = b.pins[limb]
    if (from && to) pins[limb] = lerp(from, to, amount)
    else if (amount === 0 && from) pins[limb] = [...from]
    else if (amount === 1 && to) pins[limb] = [...to]
  }
  return {
    rotations: Object.fromEntries(joints.map(joint => [joint, a.rotations[joint].clone().slerp(b.rotations[joint], amount)])) as Frame['rotations'],
    move: lerp(a.move, b.move, amount), pins,
  }
}

const opposite = (joint: string) => joint.replace(/[RL]$/, side => side === 'R' ? 'L' : 'R')
export function mirror(pose: Pose): Pose {
  const flip = (items: object | undefined, change: (value: Vec3) => Vec3) => Object.fromEntries(Object.entries(items ?? {}).map(([name, value]) => [opposite(name), change(value)]))
  const [x, y, z] = pose.move ?? [0, 0, 0]
  return { joints: flip(pose.joints, ([a, b, c]) => [a, -b, -c]), move: [-x, y, z], pins: flip(pose.pins, ([a, b, c]) => [-a, b, c]) }
}

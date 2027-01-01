import * as THREE from 'three'
import type { Frame, Vec3 } from './pose.ts'
import { toAngles, toQuaternion } from './pose.ts'
import { sampleObject, sampleWorldObject, type SceneObject } from './compositor.ts'

/** Head (and soft eye) tracking toward a world point or another scene object/actor. */
export interface GazeTarget {
  /** Absolute world point. */
  point?: Vec3
  /** Track another object's sampled transform. */
  object?: string
  /** Track another actor's path position (look at chest height). */
  actor?: string
}

export interface GazeKey extends GazeTarget {
  at: number
  strength?: number
}

export interface Gaze {
  target?: GazeTarget
  /** 0–1 blend of the look-at onto the posed head. Defaults to 1. */
  strength?: number
  keys?: GazeKey[]
}

export interface GazeActorRef {
  id: string
  height?: number
  path?: Array<{ at: number; x: number; z?: number; y?: number; yaw?: number }>
  gaze?: Gaze
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const ease = (v: number) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v) }

function samplePath(actor: GazeActorRef, time: number) {
  const path = actor.path?.length ? actor.path : [{ at: 0, x: 0 }]
  let i = 0
  while (i < path.length - 1 && path[i + 1]!.at <= time) i++
  const a = path[i]!, b = path[i + 1]
  const read = (row: typeof a) => [row.x, row.y ?? 0, row.z ?? 0, row.yaw ?? 0]
  const from = read(a)
  if (!b || time <= a.at) return { x: from[0]!, y: from[1]!, z: from[2]!, yaw: from[3]! }
  const t = (time - a.at) / (b.at - a.at), to = read(b)
  return {
    x: from[0]! + (to[0]! - from[0]!) * t,
    y: from[1]! + (to[1]! - from[1]!) * t,
    z: from[2]! + (to[2]! - from[2]!) * t,
    yaw: from[3]! + (to[3]! - from[3]!) * t,
  }
}

function validateTarget(target: unknown, label: string): asserts target is GazeTarget {
  if (!target || typeof target !== 'object' || Array.isArray(target)) throw Error(`Invalid ${label}`)
  const row = target as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['point', 'object', 'actor'].includes(key)) throw Error(`Unknown ${label} field`)
  }
  const hasPoint = row.point !== undefined
  const hasObject = row.object !== undefined
  const hasActor = row.actor !== undefined
  if (Number(hasPoint) + Number(hasObject) + Number(hasActor) !== 1)
    throw Error(`${label} needs exactly one of point, object or actor`)
  if (hasPoint) {
    if (!Array.isArray(row.point) || row.point.length !== 3 || !row.point.every(n => typeof n === 'number' && Number.isFinite(n)))
      throw Error(`Invalid ${label} point`)
  }
  if (hasObject && (typeof row.object !== 'string' || !row.object.length || row.object.length > 100))
    throw Error(`Invalid ${label} object`)
  if (hasActor && (typeof row.actor !== 'string' || !row.actor.length || row.actor.length > 100))
    throw Error(`Invalid ${label} actor`)
}

export function validateGaze(gaze: unknown, duration = 3_600_000): asserts gaze is Gaze {
  if (!gaze || typeof gaze !== 'object' || Array.isArray(gaze)) throw Error('Invalid gaze')
  const row = gaze as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['target', 'strength', 'keys'].includes(key)) throw Error('Unknown gaze field')
  }
  if (row.strength !== undefined && !(typeof row.strength === 'number' && row.strength >= 0 && row.strength <= 1))
    throw Error('Gaze strength must be within 0–1')
  if (row.target !== undefined) validateTarget(row.target, 'gaze target')
  if (row.keys !== undefined) {
    if (!Array.isArray(row.keys) || row.keys.length > 1024) throw Error('Invalid gaze keys')
    let last = -1
    for (const key of row.keys) {
      if (!key || typeof key !== 'object' || Array.isArray(key)) throw Error('Invalid gaze key')
      const k = key as Record<string, unknown>
      for (const name of Object.keys(k)) {
        if (!['at', 'strength', 'point', 'object', 'actor'].includes(name)) throw Error('Unknown gaze key field')
      }
      if (!(typeof k.at === 'number' && Number.isFinite(k.at) && k.at >= 0 && k.at <= duration && k.at > last))
        throw Error('Invalid gaze key time')
      last = k.at
      if (k.strength !== undefined && !(typeof k.strength === 'number' && k.strength >= 0 && k.strength <= 1))
        throw Error('Invalid gaze key strength')
      const target = { point: k.point, object: k.object, actor: k.actor }
      const defined = ['point', 'object', 'actor'].filter(name => k[name] !== undefined)
      if (defined.length) validateTarget(target, 'gaze key')
    }
  }
}

function resolveTarget(
  target: GazeTarget | undefined,
  time: number,
  self: GazeActorRef,
  actors: GazeActorRef[],
  objects: SceneObject[],
  poses?: ReadonlyMap<string, { position: Vec3 }>,
): Vec3 | undefined {
  if (!target) return undefined
  if (target.point) return [...target.point] as Vec3
  if (target.object) {
    const item = objects.find(o => o.id === target.object)
    if (!item) return undefined
    const simulated = poses?.get(item.id)
    const local = simulated ? { ...sampleObject(item, time), position: [...simulated.position] as Vec3 } : undefined
    return sampleWorldObject(item, objects, time, local).position
  }
  if (target.actor) {
    if (target.actor === self.id) return undefined
    const other = actors.find(a => a.id === target.actor)
    if (!other) return undefined
    const place = samplePath(other, time)
    return [place.x, place.y + (other.height ?? 5) * 0.55, place.z]
  }
  return undefined
}

export interface GazeSample {
  target?: Vec3
  strength: number
}

/** Sample gaze controls at absolute time. */
export function sampleGaze(
  actor: GazeActorRef,
  time: number,
  actors: GazeActorRef[],
  objects: SceneObject[],
  poses?: ReadonlyMap<string, { position: Vec3 }>,
): GazeSample {
  const gaze = actor.gaze
  if (!gaze) return { strength: 0 }
  let strength = gaze.strength ?? 1
  let target = gaze.target
  const keys = gaze.keys ?? []
  if (keys.length) {
    let i = 0
    while (i + 1 < keys.length && keys[i + 1]!.at <= time) i++
    const a = keys[i]!, b = keys[i + 1]
    strength = a.strength ?? strength
    target = { point: a.point, object: a.object, actor: a.actor }
    if (!a.point && !a.object && !a.actor) target = gaze.target
    if (b) {
      const t = ease((time - a.at) / Math.max(1, b.at - a.at))
      strength = strength + ((b.strength ?? strength) - strength) * t
      if (t >= 1) {
        target = { point: b.point, object: b.object, actor: b.actor }
        if (!b.point && !b.object && !b.actor) target = gaze.target
      }
    }
  }
  return { target: resolveTarget(target, time, actor, actors, objects, poses), strength: clamp(strength, 0, 1) }
}

/**
 * Bend the head (and a little torso) toward a world point after the cue pose.
 * Eyes on Minecraft/Roblox meshes are painted; head pitch/yaw sells the glance.
 */
export function applyGaze(
  frame: Frame,
  place: { x: number; y: number; z: number; yaw: number },
  height: number,
  worldTarget: Vec3 | undefined,
  strength: number,
): Frame {
  if (!worldTarget || strength <= 0) return frame
  const headHeight = place.y + height * 0.85
  const origin = new THREE.Vector3(place.x, headHeight, place.z)
  const target = new THREE.Vector3(...worldTarget)
  const yaw0 = place.yaw * Math.PI / 180
  const local = target.clone().sub(origin)
  const cos = Math.cos(yaw0), sin = Math.sin(yaw0)
  const lx = local.x * cos - local.z * sin
  const lz = local.x * sin + local.z * cos
  const ly = local.y
  const yaw = clamp(Math.atan2(lx, Math.max(0.05, lz)), -0.9, 0.9)
  const pitch = clamp(-Math.atan2(ly, Math.hypot(lx, lz)), -0.7, 0.55)
  const head = toAngles(frame.rotations.head, 'head')
  const torso = toAngles(frame.rotations.torso, 'torso')
  const aimedHead: Vec3 = [head[0] + pitch * strength, head[1] + yaw * strength, head[2]]
  const aimedTorso: Vec3 = [torso[0] + pitch * 0.2 * strength, torso[1] + yaw * 0.35 * strength, torso[2]]
  return {
    ...frame,
    rotations: {
      ...frame.rotations,
      head: toQuaternion(aimedHead),
      torso: toQuaternion(aimedTorso),
    },
  }
}

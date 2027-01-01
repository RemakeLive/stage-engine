import * as THREE from 'three'
import type { Frame, Vec3 } from './pose.ts'
import { toAngles, toQuaternion } from './pose.ts'
import { sampleObject, sampleWorldObject, type SceneObject } from './compositor.ts'
import type { Gaze, GazeTarget } from './gaze-data.ts'

export { validateGaze, type Gaze, type GazeKey, type GazeTarget } from './gaze-data.ts'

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
  const t = ease((time - a.at) / Math.max(1, b.at - a.at)), to = read(b)
  return {
    x: from[0]! + (to[0]! - from[0]!) * t,
    y: from[1]! + (to[1]! - from[1]!) * t,
    z: from[2]! + (to[2]! - from[2]!) * t,
    yaw: from[3]! + (to[3]! - from[3]!) * t,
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

export interface GazePose {
  frame: Frame
  /** Extra body yaw in degrees, applied on top of the actor path yaw. */
  bodyYaw: number
}

/**
 * Bend head, torso and body toward a world point after the cue pose.
 * Eyes on Minecraft/Roblox meshes are painted; pitch/yaw sells the glance.
 * Returns a body yaw offset so the whole character eases toward the target.
 */
export function applyGaze(
  frame: Frame,
  place: { x: number; y: number; z: number; yaw: number },
  height: number,
  worldTarget: Vec3 | undefined,
  strength: number,
): Frame {
  return aimGaze(frame, place, height, worldTarget, strength).frame
}

/** Full gaze solve including body turn. Prefer this from the live draw loop. */
export function aimGaze(
  frame: Frame,
  place: { x: number; y: number; z: number; yaw: number },
  height: number,
  worldTarget: Vec3 | undefined,
  strength: number,
): GazePose {
  if (!worldTarget || strength <= 0) return { frame, bodyYaw: 0 }
  const headHeight = place.y + height * 0.85
  const origin = new THREE.Vector3(place.x, headHeight, place.z)
  const target = new THREE.Vector3(...worldTarget)
  const yaw0 = place.yaw * Math.PI / 180
  const local = target.clone().sub(origin)
  const cos = Math.cos(yaw0), sin = Math.sin(yaw0)
  const lx = local.x * cos - local.z * sin
  const lz = local.x * sin + local.z * cos
  const ly = local.y
  const desiredYaw = Math.atan2(lx, Math.max(0.05, lz))
  // Body takes most of the turn; head finishes the glance within a softer clamp.
  const bodyShare = 0.62
  const bodyYawRad = clamp(desiredYaw * bodyShare, -0.75, 0.75) * strength
  const headYaw = clamp(desiredYaw - bodyYawRad / Math.max(strength, 1e-6), -0.55, 0.55) * strength
  const pitch = clamp(-Math.atan2(ly, Math.hypot(lx, lz)), -0.7, 0.55) * strength
  const head = toAngles(frame.rotations.head, 'head')
  const torso = toAngles(frame.rotations.torso, 'torso')
  const aimedHead: Vec3 = [head[0] + pitch, head[1] + headYaw, head[2]]
  const aimedTorso: Vec3 = [
    torso[0] + pitch * 0.45,
    torso[1] + headYaw * 0.55 + bodyYawRad * 0.25,
    torso[2],
  ]
  return {
    frame: {
      ...frame,
      rotations: {
        ...frame.rotations,
        head: toQuaternion(aimedHead),
        torso: toQuaternion(aimedTorso),
      },
    },
    bodyYaw: bodyYawRad * 180 / Math.PI,
  }
}

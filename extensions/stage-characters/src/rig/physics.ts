import { Euler, Matrix4 } from 'three'
import type { Vec3 } from './pose.ts'
import { sampleObject, type SceneObject, type ObjectTransform, type ObjectKind } from './compositor.ts'
import { sampleStorm, sampleStormWind, type StormOptions, type StormSample } from './storm.ts'
export type { ObjectPhysics } from './physics-data.ts'
export { validateObjectPhysics } from './physics-data.ts'

/** In-house fixed-timestep solver — no WASM dependency — so offline seeking stays deterministic. */
export const PHYSICS_DT = 1 / 120
export const PHYSICS_MAX_STEPS = 120 * 120 // two minutes of sim at 120 Hz

interface BodyState {
  id: string
  mass: number
  friction: number
  restitution: number
  linearDamping: number
  angularDamping: number
  half: Vec3
  position: Vec3
  rotation: Vec3
  scale: Vec3
  velocity: Vec3
  angular: Vec3
  dynamic: boolean
  kind: ObjectKind
}

function cloneVec(v: Vec3): Vec3 { return [v[0], v[1], v[2]] }
function add(a: Vec3, b: Vec3, s = 1): Vec3 { return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s] }
function scale(a: Vec3, s: number): Vec3 { return [a[0] * s, a[1] * s, a[2] * s] }
function length(a: Vec3) { return Math.hypot(a[0], a[1], a[2]) }
// World AABB of the rotated local collider. Planes keep a thin Z margin.
const rotation = new Euler(), matrix = new Matrix4()
function projectHalf(local: Vec3, angles: Vec3): Vec3 {
  const rad = Math.PI / 180
  const m = matrix.makeRotationFromEuler(rotation.set(angles[0] * rad, angles[1] * rad, angles[2] * rad, 'XYZ')).elements
  const extent = (i: number) => Math.abs(m[i]!) * local[0] + Math.abs(m[i + 4]!) * local[1] + Math.abs(m[i + 8]!) * local[2]
  return [extent(0), extent(1), extent(2)]
}

function halfExtents(kind: ObjectKind, transform: ObjectTransform): Vec3 {
  const [sx, sy, sz] = transform.scale
  if (kind === 'sphere') {
    const r = 0.5 * Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz))
    return [r, r, r]
  }
  const local: Vec3 = kind === 'plane'
    ? [0.5 * Math.abs(sx), 0.5 * Math.abs(sy), 0.02 * Math.abs(sz)]
    : [0.5 * Math.abs(sx), 0.5 * Math.abs(sy), 0.5 * Math.abs(sz)]
  return projectHalf(local, transform.rotation)
}

function initialBody(item: SceneObject): BodyState {
  if (item.parent) throw Error('Physics bodies must be root objects')
  const physics = item.physics!
  const transform = sampleObject(item, 0)
  return {
    id: item.id,
    mass: physics.mass ?? 1,
    friction: physics.friction ?? 0.4,
    restitution: physics.restitution ?? 0.2,
    // 1/s — see dampingScale. Light enough that storm wind can lift default debris.
    linearDamping: physics.linearDamping ?? 0.5,
    angularDamping: physics.angularDamping ?? 1,
    half: halfExtents(item.kind, transform),
    position: cloneVec(transform.position),
    rotation: cloneVec(transform.rotation),
    scale: cloneVec(transform.scale),
    velocity: [0, 0, 0],
    angular: [0, 0, 0],
    dynamic: physics.body === 'dynamic',
    kind: item.kind,
  }
}

function resolveGround(body: BodyState) {
  const floor = body.half[1]
  if (body.position[1] > floor) return
  body.position[1] = floor
  if (body.velocity[1] < 0) body.velocity[1] = -body.velocity[1] * body.restitution
  body.velocity[0] *= 1 - body.friction
  body.velocity[2] *= 1 - body.friction
  body.angular = scale(body.angular, 1 - body.friction * 0.5)
  // Settle thin resting contacts so planks stop jittering.
  const speed = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2])
  if (speed < 0.12 && Math.hypot(body.angular[0], body.angular[1], body.angular[2]) < 0.25) {
    body.velocity = [0, 0, 0]
    body.angular = scale(body.angular, 0.35)
  }
}

function resolvePair(a: BodyState, b: BodyState) {
  const dx = b.position[0] - a.position[0]
  const dy = b.position[1] - a.position[1]
  const dz = b.position[2] - a.position[2]
  const ox = a.half[0] + b.half[0] - Math.abs(dx)
  const oy = a.half[1] + b.half[1] - Math.abs(dy)
  const oz = a.half[2] + b.half[2] - Math.abs(dz)
  if (ox <= 0 || oy <= 0 || oz <= 0) return
  // Push along the shallowest axis.
  let axis: 0 | 1 | 2 = 1
  let overlap = oy
  if (ox < overlap) { axis = 0; overlap = ox }
  if (oz < overlap) { axis = 2; overlap = oz }
  const sign = (axis === 0 ? dx : axis === 1 ? dy : dz) >= 0 ? 1 : -1
  const push = overlap * sign
  const invA = a.dynamic ? 1 / a.mass : 0
  const invB = b.dynamic ? 1 / b.mass : 0
  const invSum = invA + invB || 1
  if (a.dynamic) a.position[axis] -= push * (invA / invSum)
  if (b.dynamic) b.position[axis] += push * (invB / invSum)
  const va = a.velocity[axis], vb = b.velocity[axis]
  const restitution = Math.min(a.restitution, b.restitution)
  const closing = vb - va
  if (closing * sign >= 0) return
  const impulse = -(1 + restitution) * closing / invSum
  if (a.dynamic) a.velocity[axis] -= impulse * invA
  if (b.dynamic) b.velocity[axis] += impulse * invB
  // Soft tumbling cue when bodies bump.
  if (a.dynamic) a.angular = add(a.angular, [hashTorque(a.id, axis, 1), hashTorque(a.id, axis, 2), hashTorque(a.id, axis, 3)], 0.4)
  if (b.dynamic) b.angular = add(b.angular, [hashTorque(b.id, axis, 4), hashTorque(b.id, axis, 5), hashTorque(b.id, axis, 6)], 0.4)
}

function hashTorque(id: string, axis: number, salt: number) {
  let h = salt * 17 + axis * 31
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  const n = Math.sin(h * 0.001 + 12.9898) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}

/** Timestep-independent damping factor. `damping` is a rate in 1/s. */
export function dampingScale(damping: number, dt: number) {
  const rate = Number.isFinite(damping) ? Math.max(0, damping) : 0
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
  return Math.exp(-rate * step)
}

function integrateBody(body: BodyState, storm: StormSample, dt: number) {
  const wind = sampleStormWind(storm, body.position)
  const accel = add([0, -9.81, 0], scale(wind.force, 1 / body.mass))
  body.velocity = add(body.velocity, accel, dt)
  body.angular = add(body.angular, wind.torque, dt)
  const damp = dampingScale(body.linearDamping, dt)
  const adamp = dampingScale(body.angularDamping, dt)
  body.velocity = scale(body.velocity, damp)
  body.angular = scale(body.angular, adamp)
  // Soft clamp keeps extreme storms from exploding the cache.
  if (length(body.velocity) > 80) body.velocity = scale(body.velocity, 80 / length(body.velocity))
  if (length(body.angular) > 40) body.angular = scale(body.angular, 40 / length(body.angular))
  body.position = add(body.position, body.velocity, dt)
  body.rotation = add(body.rotation, scale(body.angular, 180 / Math.PI), dt)
  body.half = halfExtents(body.kind, body)
}

function step(bodies: BodyState[], storm: StormSample, dt: number) {
  for (const body of bodies) {
    if (!body.dynamic) continue
    // Subdivide fast movers so thin AABBs do not tunnel through the ground or each other.
    const travel = length(body.velocity) * dt
    const limit = Math.max(body.half[0], body.half[1], body.half[2]) * 0.45
    const slices = travel > limit ? Math.min(8, Math.ceil(travel / Math.max(limit, 1e-4))) : 1
    const slice = dt / slices
    for (let i = 0; i < slices; i++) {
      integrateBody(body, storm, slice)
      resolveGround(body)
    }
  }
  for (const body of bodies) if (body.dynamic) resolveGround(body)
  // Two passes make stacked / tumbling contacts settle more believably within one tick.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) resolvePair(bodies[i]!, bodies[j]!)
    }
  }
}

function snapshot(bodies: BodyState[]): BodyState[] {
  return bodies.map(body => ({
    ...body,
    half: cloneVec(body.half),
    position: cloneVec(body.position),
    rotation: cloneVec(body.rotation),
    scale: cloneVec(body.scale),
    velocity: cloneVec(body.velocity),
    angular: cloneVec(body.angular),
  }))
}

/**
 * Seekable physics sampler. Replays a fixed 120 Hz step from t=0 (or continues
 * forward from a cached time) so scrubbing and offline frames match.
 */
export function createPhysicsWorld(storm?: StormOptions) {
  let cachedAt = -1
  let cached: BodyState[] = []
  let signature = ''

  function signatureOf(items: SceneObject[]) {
    return JSON.stringify(items.filter(i => i.physics).map(i => ({
      id: i.id, kind: i.kind, physics: i.physics, position: i.position, rotation: i.rotation, scale: i.scale, keys: i.keys,
    }))) + '|' + JSON.stringify(storm ?? null)
  }

  function ensure(items: SceneObject[], time: number) {
    const next = signatureOf(items)
    const targets = items.filter(item => item.physics)
    if (!targets.length) { cached = []; cachedAt = -1; signature = next; return [] }
    // Absolute capped step index makes paused, incremental and random seeks agree.
    const seconds = Math.max(0, Number.isFinite(time) ? time : 0) / 1000
    const goal = Math.min(PHYSICS_MAX_STEPS, Math.round(seconds / PHYSICS_DT))
    if (next !== signature || goal < cachedAt || cachedAt < 0) {
      cached = targets.map(initialBody)
      cachedAt = 0
      signature = next
    }
    if (cachedAt < goal) {
      const keyed = targets.flatMap((item, i) => !cached[i]!.dynamic && item.keys?.length ? [{ item, body: cached[i]! }] : [])
      while (cachedAt < goal) {
        const t = cachedAt * PHYSICS_DT
        for (const { item, body } of keyed) {
          const pose = sampleObject(item, (t + PHYSICS_DT) * 1000)
          body.position = pose.position
          body.rotation = pose.rotation
          body.scale = pose.scale
          body.half = halfExtents(item.kind, pose)
        }
        step(cached, sampleStorm(storm, t * 1000), PHYSICS_DT)
        cachedAt++
      }
    }
    return snapshot(cached)
  }

  return {
    sample(items: SceneObject[], time: number): Map<string, ObjectTransform> {
      const bodies = ensure(items, time)
      const out = new Map<string, ObjectTransform>()
      for (const body of bodies) {
        if (!body.dynamic && time > 0) {
          // Static bodies still follow authored keys when not simulating.
          const item = items.find(i => i.id === body.id)
          if (item) out.set(body.id, sampleObject(item, time))
          else out.set(body.id, { position: cloneVec(body.position), rotation: cloneVec(body.rotation), scale: cloneVec(body.scale) })
        } else {
          out.set(body.id, {
            position: cloneVec(body.position),
            rotation: cloneVec(body.rotation),
            scale: cloneVec(body.scale),
          })
        }
      }
      return out
    },
    reset() { cachedAt = -1; cached = []; signature = '' },
  }
}

export type PhysicsWorld = ReturnType<typeof createPhysicsWorld>

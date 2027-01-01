import * as THREE from 'three'
import type { Vec3 } from './pose.ts'
import { validateProceduralLife, type ProceduralLife } from './life-data.ts'

export { lifeModes, validateProceduralLife, type LifeMode, type ProceduralLife } from './life-data.ts'

const TAU = Math.PI * 2
const wingName = /wing|ala|flap|arm|forearm|humerus|ulna|feather|penn|primar|secondar|aileron/i
const legName = /leg|thigh|shin|calf|foot|paw|ankle|femur|tibia|hind|rear/i
const leftWord = /left|izq|gauche/i
const rightWord = /right|der|droite/i

export function lifeTimeMs(life: ProceduralLife, layerTimeMs: number) {
  const rate = life.rate ?? 1
  const phase = life.phaseMs ?? 0
  const time = Number.isFinite(layerTimeMs) ? layerTimeMs : 0
  return time * rate + phase
}

export type WingStance = 'folded' | 'spread'

type Rest = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
type Part = {
  node: THREE.Object3D
  rest: Rest
  side: -1 | 0 | 1
  role: 'wing' | 'leg' | 'body'
  /** Local-space shoulder/hip pivot used when the node origin is not the joint. */
  pivot: THREE.Vector3
  stance: WingStance
}

function sideScore(name: string, side: 'left' | 'right') {
  const letter = side === 'left' ? 'l' : 'r'
  const word = side === 'left' ? leftWord : rightWord
  let score = 0
  if (word.test(name)) score += 3
  // `_L`, `.L`, token `L` — case-insensitive, but not the trailing letter of ordinary words.
  const sep = new RegExp(`(?:^|[^a-z0-9])${letter}(?![a-z])|[._-]${letter}(?![a-z])`, 'i')
  if (sep.test(name)) score += 2
  // camelCase `WingL` / `WingR` — capital L/R only, so `Tail` does not match.
  if (new RegExp(`[a-z]${letter.toUpperCase()}(?![a-zA-Z])`).test(name)) score += 2
  return score
}

/**
 * Left = −1, right = +1. Prefers explicit Left/Right / L/R tokens (including camelCase
 * `WingL`), then the node's body-relative X (positive X → left).
 */
export function sideOf(name: string, localX = 0): -1 | 0 | 1 {
  const left = sideScore(name, 'left')
  const right = sideScore(name, 'right')
  if (left !== right) return left > right ? -1 : 1
  if (Math.abs(localX) > 1e-5) return localX > 0 ? -1 : 1
  return 0
}

function capture(node: THREE.Object3D): Rest {
  return { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() }
}

function restore(node: THREE.Object3D, rest: Rest) {
  node.position.copy(rest.position)
  node.quaternion.copy(rest.quaternion)
  node.scale.copy(rest.scale)
}

/** Bounds of this node's meshes in the node's local space. */
function localBounds(node: THREE.Object3D): THREE.Box3 | undefined {
  node.updateWorldMatrix(true, true)
  const inv = node.matrixWorld.clone().invert()
  const box = new THREE.Box3()
  let found = false
  node.traverse(child => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    const geometry = mesh.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    if (!geometry.boundingBox) return
    const local = geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
    if (!found) { box.copy(local); found = true }
    else box.union(local)
  })
  return found ? box : undefined
}

/** Insects ship wide and flat; birds often hang the wing under the joint. */
export function wingStanceFromBox(box: THREE.Box3): WingStance {
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  if (size.x >= size.y * 1.15 && center.y >= -size.y * 0.2) return 'spread'
  return 'folded'
}

/**
 * Shoulder/hip = body-facing edge of the mesh when the origin is not already there.
 * Left wings live at +X, so the body is toward −X (box.min.x). Right wings mirror.
 */
export function jointPivot(node: THREE.Object3D, side: -1 | 0 | 1, role: 'wing' | 'leg'): THREE.Vector3 {
  const box = localBounds(node)
  if (!box || box.isEmpty()) return new THREE.Vector3()
  const size = box.getSize(new THREE.Vector3())
  // Direction in local X that points toward the body midline.
  const towardBody = side !== 0 ? side : (Math.abs(node.position.x) > 1e-5 ? -Math.sign(node.position.x) : -1)
  // Left (side −1, +X) → min X; right (side +1, −X) → max X.
  const x = towardBody < 0 ? box.min.x : box.max.x
  const y = role === 'wing'
    ? THREE.MathUtils.clamp(0, box.min.y, box.max.y)
    : box.max.y
  const z = (box.min.z + box.max.z) * 0.5
  const pivot = new THREE.Vector3(x, y, z)
  // Origin already near the joint — keep the authored pivot.
  const span = Math.max(size.x, size.y, size.z, 1e-6)
  if (pivot.length() < span * 0.12) return new THREE.Vector3()
  return pivot
}

function ancestorHasRole(node: THREE.Object3D, role: 'wing' | 'leg', driven: Map<THREE.Object3D, 'wing' | 'leg'>) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (driven.get(parent) === role) return true
  }
  return false
}

export function classify(root: THREE.Object3D): Part[] {
  const parts: Part[] = []
  const driven = new Map<THREE.Object3D, 'wing' | 'leg'>()
  root.updateWorldMatrix(true, true)
  root.traverse(node => {
    if (node === root || !node.name) return
    const role: 'wing' | 'leg' | undefined = wingName.test(node.name) ? 'wing'
      : legName.test(node.name) ? 'leg' : undefined
    if (!role) return
    // Parent group already drives this limb — skip child meshes like `Wing_R • Wildlife`.
    if (ancestorHasRole(node, role, driven)) return
    const side = sideOf(node.name, node.position.x)
    const box = localBounds(node)
    driven.set(node, role)
    parts.push({
      node,
      rest: capture(node),
      side,
      role,
      // Legs keep the authored origin: hop/walk should not slide the hip via a mesh-edge pivot.
      pivot: role === 'wing' ? jointPivot(node, side, role) : new THREE.Vector3(),
      stance: role === 'wing' && box ? wingStanceFromBox(box) : 'folded',
    })
  })
  return parts
}

function applyEuler(node: THREE.Object3D, rest: Rest, euler: Vec3, pivot?: THREE.Vector3) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, 'YXZ'))
  node.quaternion.copy(rest.quaternion).multiply(q)
  if (!pivot || pivot.lengthSq() < 1e-12) {
    node.position.copy(rest.position)
    return
  }
  // Keep the joint fixed: p' = R·p ⇒ δ = p − R·p in rest space, then to parent space.
  const delta = pivot.clone().sub(pivot.clone().applyQuaternion(q))
  node.position.copy(rest.position).add(delta.applyQuaternion(rest.quaternion))
}

const smooth01 = (v: number) => {
  const t = Math.min(1, Math.max(0, v))
  return t * t * (3 - 2 * t)
}

/**
 * Flap Z angle relative to rest. Positive values open/raise in the −side × angle sense.
 * Cycle = powered strokes with eased sine, then a short glide that holds near the open pose.
 * Spread wings (insects) oscillate through rest; folded wings (birds) keep a positive open bias.
 */
export function flapStroke(seconds: number, amplitude: number, stance: WingStance = 'folded') {
  const cycle = ((seconds * 2.35) % 1 + 1) % 1
  const powered = cycle < 0.72
  const local = powered ? cycle / 0.72 : 0
  // Ease through mid-stroke so the beat is not a raw sine kink.
  const wave = powered ? Math.sin(local * TAU) * (0.65 + 0.35 * smooth01(Math.sin(local * Math.PI))) : 0
  if (stance === 'spread') {
    // Glide holds near the authored rest (0); powered strokes go above and below.
    return (powered ? wave * 0.58 : Math.sin(seconds * TAU * 0.35) * 0.04) * amplitude
  }
  const open = 0.72
  const beat = powered ? wave * 0.42 : Math.sin(seconds * TAU * 0.4) * 0.03
  return (open + beat) * amplitude
}

/** Body bob synced to the powered flap stroke (positive on the down-beat). */
export function flapBodyBob(seconds: number, amplitude: number) {
  const cycle = ((seconds * 2.35) % 1 + 1) % 1
  if (cycle >= 0.72) return 0.01 * amplitude
  const local = cycle / 0.72
  return Math.max(0, -Math.sin(local * TAU)) * 0.045 * amplitude
}

/** @deprecated Use flapStroke. Kept as an alias for older call sites. */
export function flapOpenAngle(seconds: number, amplitude: number, stance: WingStance = 'folded') {
  return flapStroke(seconds, amplitude, stance)
}

/** Bind once after GLB load. Seek each frame with absolute layer time. */
export function bindProceduralLife(root: THREE.Object3D) {
  const parts = classify(root)
  const body = {
    node: root, rest: capture(root), side: 0 as const, role: 'body' as const,
    pivot: new THREE.Vector3(), stance: 'folded' as const,
  }
  const channels = [...parts, body]
  const wings = parts.filter(p => p.role === 'wing')
  const legs = parts.filter(p => p.role === 'leg')
  let active: ProceduralLife | undefined

  function reset() {
    if (!active) return
    active = undefined
    for (const part of parts) restore(part.node, part.rest)
    restore(body.node, body.rest)
  }

  return {
    reset,
    /** Test helper: limb nodes the binder will drive. */
    parts: () => parts.map(p => ({
      name: p.node.name, side: p.side, role: p.role, stance: p.stance,
      pivot: p.pivot.toArray() as Vec3,
    })),
    seek(life: ProceduralLife | undefined, layerTimeMs: number) {
      reset()
      if (!life || life.enabled === false) {
        return
      }
      validateProceduralLife(life)
      active = life
      // Capture the current clip sample after the previous offset has been removed.
      for (const part of channels) {
        part.rest.position.copy(part.node.position)
        part.rest.quaternion.copy(part.node.quaternion)
        part.rest.scale.copy(part.node.scale)
      }
      const seconds = lifeTimeMs(life, layerTimeMs) / 1000
      const amp = life.amplitude ?? 1
      if (life.mode === 'flap') {
        const bob = flapBodyBob(seconds, amp)
        if (wings.length) {
          for (const wing of wings) {
            const side = wing.side || (wing.node.position.x >= 0 ? -1 : 1)
            const stroke = flapStroke(seconds, amp, wing.stance)
            const pitch = wing.stance === 'folded' ? 0.06 * amp : Math.sin(seconds * TAU * 2.35) * 0.03 * amp
            // Negative side × angle ⇒ left (+X) rotates +Z when angle > 0 (tip swings out).
            applyEuler(wing.node, wing.rest, [pitch, 0, -side * stroke], wing.pivot)
          }
          applyEuler(body.node, body.rest, [-bob * 1.8, Math.sin(seconds * TAU * 0.55) * 0.03 * amp, 0])
          body.node.position.y = body.rest.position.y + bob
        } else {
          // Single-mesh birds: rock and pump the whole body.
          const beat = Math.sin(seconds * TAU * 2.35)
          applyEuler(body.node, body.rest, [beat * 0.18 * amp, 0, Math.sin(seconds * TAU * 1.2) * 0.08 * amp])
          body.node.position.y = body.rest.position.y + Math.max(0, -beat) * 0.06 * amp
        }
        return
      }
      if (life.mode === 'walk') {
        const gait = Math.sin(seconds * TAU * 1.6)
        if (legs.length) {
          for (const leg of legs) {
            const side = leg.side || (legs.indexOf(leg) % 2 ? 1 : -1)
            applyEuler(leg.node, leg.rest, [side * gait * 0.55 * amp, 0, 0])
          }
        } else {
          body.node.position.y = body.rest.position.y + Math.abs(gait) * 0.04 * amp
          applyEuler(body.node, body.rest, [0, gait * 0.06 * amp, Math.sin(seconds * TAU * 3.2) * 0.04 * amp])
        }
        if (wings.length) for (const wing of wings) {
          const side = wing.side || (wing.node.position.x >= 0 ? -1 : 1)
          const held = wing.stance === 'spread' ? 0.12 : 0.45
          applyEuler(wing.node, wing.rest, [0.1 * amp, 0, -side * (held + gait * 0.08) * amp], wing.pivot)
        }
        return
      }
      if (life.mode === 'hop') {
        const cycle = ((seconds % 0.55) + 0.55) % 0.55
        const u = cycle / 0.55
        const lift = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) : 0
        body.node.position.y = body.rest.position.y + lift * 0.35 * amp
        applyEuler(body.node, body.rest, [-lift * 0.25 * amp, 0, 0])
        // Legs rotate about their authored origin so hop clearance matches earlier builds.
        if (legs.length) for (const leg of legs) applyEuler(leg.node, leg.rest, [lift * 0.9 * amp, 0, 0])
        if (wings.length) for (const wing of wings) {
          const side = wing.side || (wing.node.position.x >= 0 ? -1 : 1)
          const base = wing.stance === 'spread' ? 0.1 : 0.4
          applyEuler(wing.node, wing.rest, [0, 0, -side * (base + lift * 0.55) * amp], wing.pivot)
        }
        return
      }
      // swim
      const wave = Math.sin(seconds * TAU * 1.1)
      const wiggle = Math.sin(seconds * TAU * 2.2)
      if (wings.length || legs.length) {
        for (const part of parts) {
          const side = part.side || (part.node.position.x >= 0 ? -1 : 1)
          applyEuler(part.node, part.rest, part.role === 'wing'
            ? [0.25 * amp + wave * 0.25 * amp, 0, -side * 0.45 * amp]
            : [wave * side * 0.4 * amp, 0, 0], part.role === 'wing' ? part.pivot : undefined)
        }
      }
      applyEuler(body.node, body.rest, [0.15 * amp, wiggle * 0.25 * amp, wave * 0.08 * amp])
      body.node.position.y = body.rest.position.y + Math.sin(seconds * TAU * 0.7) * 0.05 * amp
    },
    dispose() { reset() },
  }
}

export type ProceduralLifeBinding = ReturnType<typeof bindProceduralLife>

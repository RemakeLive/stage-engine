import * as THREE from 'three'
import type { Vec3 } from './pose.ts'

/** Secondary motion for GLB animals that ship without clips. Absolute-time, seek-safe. */
export type LifeMode = 'flap' | 'walk' | 'hop' | 'swim'
export interface ProceduralLife {
  mode: LifeMode
  /** False restores the underlying clip or bind pose for this channel. Defaults to true. */
  enabled?: boolean
  /** Playback multiplier from −8 to 8. Zero freezes the pose at the phase. */
  rate?: number
  /** Motion size from 0 to 2. */
  amplitude?: number
  /** Millisecond offset added before rate scaling. */
  phaseMs?: number
}

export const lifeModes: LifeMode[] = ['flap', 'walk', 'hop', 'swim']

const TAU = Math.PI * 2
const wingName = /wing|ala|flap|arm|forearm|humerus|ulna|feather|penn|primar|secondar|aileron/i
const legName = /leg|thigh|shin|calf|foot|paw|ankle|femur|tibia|hind|rear/i
const leftName = /(^|[^a-z])(l|left|izq|gauche)([^a-z]|$)|_l$|\.l$/i
const rightName = /(^|[^a-z])(r|right|der|droite)([^a-z]|$)|_r$|\.r$/i

export function validateProceduralLife(life: unknown): asserts life is ProceduralLife {
  if (!life || typeof life !== 'object' || Array.isArray(life)) throw Error('Invalid procedural life')
  const row = life as Record<string, unknown>
  if (!lifeModes.includes(row.mode as LifeMode)) throw Error('Unknown procedural life mode')
  if (row.enabled !== undefined && typeof row.enabled !== 'boolean') throw Error('Invalid procedural life')
  for (const key of ['rate', 'amplitude', 'phaseMs'] as const) {
    if (row[key] === undefined) continue
    if (typeof row[key] !== 'number' || !Number.isFinite(row[key])) throw Error('Invalid procedural life')
  }
  if (row.rate !== undefined && (Math.abs(row.rate as number) > 8)) throw Error('Procedural life rate must be within ±8')
  if (row.amplitude !== undefined && ((row.amplitude as number) < 0 || (row.amplitude as number) > 2))
    throw Error('Procedural life amplitude must be within 0–2')
  if (row.phaseMs !== undefined && Math.abs(row.phaseMs as number) > 86_400_000)
    throw Error('Procedural life phase must be within ±1 day')
  for (const key of Object.keys(row)) {
    if (!['mode', 'enabled', 'rate', 'amplitude', 'phaseMs'].includes(key)) throw Error('Unknown procedural life field')
  }
}

export function lifeTimeMs(life: ProceduralLife, layerTimeMs: number) {
  const rate = life.rate ?? 1
  const phase = life.phaseMs ?? 0
  const time = Number.isFinite(layerTimeMs) ? layerTimeMs : 0
  return time * rate + phase
}

type Rest = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
type Part = { node: THREE.Object3D; rest: Rest; side: -1 | 0 | 1; role: 'wing' | 'leg' | 'body' }

function sideOf(name: string): -1 | 0 | 1 {
  if (leftName.test(name)) return -1
  if (rightName.test(name)) return 1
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

function classify(root: THREE.Object3D): Part[] {
  const parts: Part[] = []
  root.traverse(node => {
    if (node === root || !node.name) return
    const name = node.name
    if (wingName.test(name)) parts.push({ node, rest: capture(node), side: sideOf(name), role: 'wing' })
    else if (legName.test(name)) parts.push({ node, rest: capture(node), side: sideOf(name), role: 'leg' })
  })
  return parts
}

function applyEuler(node: THREE.Object3D, rest: Rest, euler: Vec3) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, 'YXZ'))
  node.quaternion.copy(rest.quaternion).multiply(q)
}

/** Bind once after GLB load. Seek each frame with absolute layer time. */
export function bindProceduralLife(root: THREE.Object3D) {
  const parts = classify(root)
  const body = { node: root, rest: capture(root), side: 0 as const, role: 'body' as const }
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
        const beat = Math.sin(seconds * TAU * 2.4)
        if (wings.length) {
          for (const wing of wings) {
            const side = wing.side || 1
            applyEuler(wing.node, wing.rest, [0, 0, side * beat * 0.85 * amp])
          }
        } else {
          // Single-mesh birds: rock and pump the whole body.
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
          const side = wing.side || 1
          applyEuler(wing.node, wing.rest, [0.25 * amp, 0, side * (0.35 + gait * 0.08) * amp])
        }
        return
      }
      if (life.mode === 'hop') {
        const cycle = ((seconds % 0.55) + 0.55) % 0.55
        const u = cycle / 0.55
        const lift = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) : 0
        body.node.position.y = body.rest.position.y + lift * 0.35 * amp
        applyEuler(body.node, body.rest, [-lift * 0.25 * amp, 0, 0])
        if (legs.length) for (const leg of legs) applyEuler(leg.node, leg.rest, [lift * 0.9 * amp, 0, 0])
        if (wings.length) for (const wing of wings) {
          const side = wing.side || 1
          applyEuler(wing.node, wing.rest, [0, 0, side * lift * 0.7 * amp])
        }
        return
      }
      // swim
      const wave = Math.sin(seconds * TAU * 1.1)
      const wiggle = Math.sin(seconds * TAU * 2.2)
      if (wings.length || legs.length) {
        for (const part of parts) {
          const side = part.side || 1
          applyEuler(part.node, part.rest, part.role === 'wing'
            ? [0.4 * amp + wave * 0.35 * amp, 0, side * 0.2 * amp]
            : [wave * side * 0.4 * amp, 0, 0])
        }
      }
      applyEuler(body.node, body.rest, [0.15 * amp, wiggle * 0.25 * amp, wave * 0.08 * amp])
      body.node.position.y = body.rest.position.y + Math.sin(seconds * TAU * 0.7) * 0.05 * amp
    },
    dispose() { reset() },
  }
}

export type ProceduralLifeBinding = ReturnType<typeof bindProceduralLife>

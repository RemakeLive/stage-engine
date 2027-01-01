import type { Reveal } from '../../../extensions/stage-characters/src/rig/reveal.ts'
import { l } from '../i18n.ts'
import { outdoorDefaults, type Outdoors } from '../../../extensions/stage-characters/src/rig/outdoor-data.ts'
import type { ModelAnimation } from '../../../extensions/stage-characters/src/rig/animation-data.ts'
import type { ProceduralLife } from '../../../extensions/stage-characters/src/rig/life-data.ts'
import type { ObjectPhysics } from '../../../extensions/stage-characters/src/rig/physics-data.ts'
import type { Gaze } from '../../../extensions/stage-characters/src/rig/gaze-data.ts'
import type { StormOptions } from '../../../extensions/stage-characters/src/rig/storm-data.ts'
import type { MaterialOverrides } from '../../../extensions/stage-characters/src/rig/material-data.ts'

// Data only. The optional runtime validates advanced layers. Studio never
// stores editor cursors, viewport overrides or renderer objects in a layer.
export type Vec3 = [number, number, number]
export type Transform = { position: Vec3; rotation: Vec3; scale: Vec3 }
export type Key = Transform & { at: number; interpolation?: 'linear' | 'smooth' | 'hold' }
export type Shot = { at: number; from: Vec3; to: Vec3; fov: number; cut?: boolean }
export const kinds = ['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'group', 'light'] as const
export type Kind = typeof kinds[number] | 'model' | 'particles'
export type Particle = { count: number; speed: number; spread: number; size: number }
export type Item = {
  reveal?: Reveal
  id: string; kind: Kind; name?: string; parent?: string; visible?: boolean
  position: Vec3; rotation?: Vec3; scale?: Vec3; keys?: Key[]
  color?: string; intensity?: number; particle?: Particle
  glb?: string; materialOverrides?: MaterialOverrides; animation?: ModelAnimation
  life?: ProceduralLife; physics?: ObjectPhysics
  material?: { roughness?: number; metalness?: number; opacity?: number; emissive?: string; emissiveIntensity?: number }
}
export type ActorPose = { at: number; x: number; y?: number; z?: number; yaw?: number }
export type Action = { at: number; play: string; fade?: number; speed?: number }
export type Rig = 'minecraft' | 'R15' | 'R6'
export type BodyShape = 'classic' | 'slender' | 'buff' | 'tall' | 'child'
export type Actor = {
  id: string; height?: number; path?: ActorPose[]; cues: Action[]
  look: { kind: 'minecraft'; slim?: boolean; bend?: boolean; skin?: string }
    | { kind: 'roblox'; rig?: 'R15' | 'R6'; shape?: BodyShape; shirt?: string; pants?: string
        colors?: { skin?: string; shirt?: string; pants?: string } }
  // Imported clips are opaque to these controls. Cue edits only change references.
  clips?: Record<string, unknown>
  gaze?: Gaze
}
export type Model = {
  actors: Actor[]; shots: Shot[]; objects: Item[]; background: string
  lighting: { exposure?: number; fill?: number; fog?: number }
  skeleton?: boolean
  captions?: { at: number; text: string }[]
  environment?: 'cinematic' | 'village' | ''
  atmosphere?: { outdoors?: Outdoors; [key: string]: unknown }
  atmosphereKeys?: { at: number }[]
  storm?: StormOptions
}
export { MAX_SCENE_OBJECTS as maxObjects } from '../../../extensions/stage-characters/src/object-budget.ts'
import { MAX_ACTORS as maxActors, MAX_TRACK_KEYS as maxKeys, MAX_SCENE_LIGHTS as maxLights,
  MAX_PARENT_DEPTH } from '../../../extensions/stage-characters/src/object-budget.ts'
export { maxActors, maxLights, maxKeys }

export function initialModel(): Model {
  return {
    actors: [], background: '#d2e0ed', lighting: { exposure: 1, fill: .74 },
    shots: [{ at: 0, from: [5, 4, 8], to: [0, .72, 0], fov: 34 }],
    // A new layer starts with one editable primitive. Scenes and examples
    // belong to the external catalog, independent of this editor tool.
    objects: [
      { id: 'box', kind: 'box', position: [0, .9, 0], scale: [1.8, 1.8, 1.8], color: '#324572' },
    ],
  }
}

function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw Error('Invalid Stage 3D ' + field)
}

function fields(value: unknown, allowed: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value))
    && Object.keys(value).every(k => allowed.includes(k)), 'fields')
}
const within = (v: unknown, min: number, max: number) => typeof v === 'number' && v >= min && v <= max
const color = (v: unknown) => typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v)
const vec = (v: unknown, min = -1e6, max = 1e6): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && [0, 1, 2].every(i => within(v[i], min, max))
function poseFields(item: Record<string, unknown>, key = false, minScale = .001) {
  check(vec(item.position) && (!key && item.rotation === undefined || vec(item.rotation))
    && (!key && item.scale === undefined || vec(item.scale, minScale, 1000)), 'transform')
}

function track(value: unknown, duration: number, names: string[], validate: (key: Record<string, unknown>) => void) {
  check(Array.isArray(value) && value.length <= maxKeys, 'track')
  let last = -1
  for (const row of value) {
    fields(row, ['at', ...names])
    check(typeof row.at === 'number' && row.at > last && within(row.at, 0, duration), 'key time')
    last = row.at
    validate(row)
  }
}

// Fast path for the original primitive schema. Keep a separate, smaller working set here:
// models and advanced properties must go through extension validation.
export function validateModel(value: unknown, duration: number): Model {
  fields(value, ['actors', 'objects', 'shots', 'background', 'lighting'])
  check(Number.isFinite(duration) && duration >= 0 && Array.isArray(value.actors) && !value.actors.length
    && color(value.background) && Array.isArray(value.objects) && value.objects.length <= 2560, 'layer')
  const light = value.lighting
  fields(light, ['exposure', 'fill', 'fog'])
  check((light.exposure === undefined || within(light.exposure, .3, 2))
    && (light.fill === undefined || within(light.fill, 0, 2))
    && (light.fog === undefined || within(light.fog, .25, 2)), 'lighting')
  check(Array.isArray(value.shots) && value.shots.length, 'camera')
  track(value.shots, duration, ['from', 'to', 'fov', 'cut'], shot => {
    const { from, to, fov, cut } = shot
    check(vec(from) && vec(to) && from.some((n, i) => Math.abs(n - to[i]!) > 1e-6)
      && within(fov, 10, 100) && (cut === undefined || typeof cut === 'boolean'), 'camera')
  })
  const items = new Map<string, Item>()
  let keys = 0, lights = 0
  for (const item of value.objects) {
    fields(item, ['id', 'kind', 'name', 'parent', 'visible', 'position', 'rotation', 'scale', 'keys', 'color', 'intensity', 'material'])
    check(typeof item.id === 'string' && /^[a-z][\w-]{0,63}$/i.test(item.id) && !items.has(item.id)
      && kinds.includes(item.kind as typeof kinds[number]) && (item.parent === undefined || typeof item.parent === 'string' && item.parent)
      && (item.name === undefined || typeof item.name === 'string' && item.name.length <= 100)
      && (item.visible === undefined || typeof item.visible === 'boolean')
      && (item.color === undefined || color(item.color))
      && (item.intensity === undefined || within(item.intensity, 0, 100)), 'object')
    if (item.kind === 'light') check(++lights <= maxLights, 'light count')
    if (item.material !== undefined) {
      fields(item.material, ['roughness', 'metalness'])
      check(Object.values(item.material).every(v => within(v, 0, 1)), 'material')
    }
    poseFields(item)
    if (item.keys !== undefined) {
      track(item.keys, duration, ['position', 'rotation', 'scale', 'interpolation'], key => {
        check(++keys <= 81_920 && [undefined, 'linear', 'smooth', 'hold'].includes(key.interpolation as string), 'key')
        poseFields(key, true)
      })
    }
    items.set(item.id, item as Item)
  }
  for (const item of items.values()) {
    let p = item.parent, depth = 0
    while (p) {
      const group = items.get(p)
      check(++depth <= MAX_PARENT_DEPTH && group?.kind === 'group', 'hierarchy')
      p = group.parent
    }
  }
  return value as Model
}

export function marks(model: Model, id: string): { at: number }[] {
  if (id === '') return model.shots
  const actor = model.actors.find(a => a.id === id)
  if (!actor) return model.objects.find(o => o.id === id)?.keys ?? []
  // The shared timeline includes both motion cues and position keys, with
  // one seek target when they coincide. K only edits the position track.
  const times = [...actor.path ?? [], ...actor.cues].map(k => k.at)
  return [...new Set(times)].sort((a, b) => a - b).map(at => ({ at }))
}

// The first camera shot holds back to time zero. Objects use their static
// transform until the first key. Match the renderer's local XYZ sampling.
function mix(a: Vec3, b: Vec3, f: number): Vec3 {
  return a.map((n, i) => n + (b[i]! - n) * f) as Vec3
}
const smooth = (f: number) => f * f * (3 - 2 * f)
export function pose(item: Item, time: number): Transform {
  const keys = item.keys ?? []
  const i = keys.findLastIndex(k => k.at <= time)
  const a = keys[i], b = keys[i + 1]
  if (!a) return { position: item.position, rotation: item.rotation ?? [0, 0, 0], scale: item.scale ?? [1, 1, 1] }
  if (!b || a.interpolation === 'hold') return { position: a.position, rotation: a.rotation, scale: a.scale }
  const t = (time - a.at) / (b.at - a.at), f = a.interpolation === 'smooth' ? smooth(t) : t
  return { position: mix(a.position, b.position, f), rotation: mix(a.rotation, b.rotation, f), scale: mix(a.scale, b.scale, f) }
}

export function camera(model: Model, time: number): Shot {
  const i = Math.max(0, model.shots.findLastIndex(s => s.at <= time))
  const a = model.shots[i]!, b = model.shots[i + 1]
  if (a.at === time) return a
  const f = b && !b.cut && time > a.at ? smooth((time - a.at) / (b.at - a.at)) : 0
  if (!b || !f) return { at: time, from: a.from, to: a.to, fov: a.fov }
  return { at: time, from: mix(a.from, b.from, f), to: mix(a.to, b.to, f), fov: a.fov + (b.fov - a.fov) * f }
}

export function editable(model: Model, id: string, time: number, autoKey: boolean): boolean {
  if (!Number.isFinite(time) || time < 0) return false
  const actor = model.actors.find(a => a.id === id)
  if (id && !actor && !model.objects.some(o => o.id === id)) return false
  const keys = actor ? actor.path ?? [] : marks(model, id)
  if (keys.some(k => k.at === time)) return true
  if (autoKey) return keys.length < maxKeys
  if (actor) return keys.length < 2
  return id === '' ? keys.length === 1 : !keys.length || keys[0]!.at > time
}

export function put<T extends { at: number }>(keys: T[], key: T): T[] {
  const result = keys.filter(k => k.at !== key.at)
  check(result.length < maxKeys, 'track length')
  result.push(key)
  return result.sort((a, b) => a.at - b.at)
}

export function replace(model: Model, item: Item): Model {
  return { ...model, objects: model.objects.map(o => o.id === item.id ? item : o) }
}

// The shared panel applies its patch to a private copy. Keep all existing
// atmosphere colors and keys, and never mutate bindings in a history entry.
export function editOutdoors(model: Model, update?: (settings: Outdoors) => void): Model {
  const atmosphere = { ...model.atmosphere }
  const next: Model = { ...model, atmosphere }
  if (update) {
    const settings = { ...(atmosphere.outdoors ?? outdoorDefaults()) }
    if (settings.water) settings.water = { ...settings.water }
    if (settings.dome) settings.dome = { ...settings.dome }
    update(settings)
    atmosphere.outdoors = settings
  } else {
    delete atmosphere.outdoors
    if (!Object.keys(atmosphere).length) delete next.atmosphere
  }
  return next
}

export function removeObject(model: Model, id: string): Model {
  const next = { ...model, objects: model.objects.filter(o => o.id !== id) }
  const settings = model.atmosphere?.outdoors
  if (settings?.water?.object !== id && settings?.dome?.object !== id) return next
  return editOutdoors(next, outdoors => {
    if (outdoors.water?.object === id) delete outdoors.water
    if (outdoors.dome?.object === id) delete outdoors.dome
  })
}

export function replaceActor(model: Model, actor: Actor): Model {
  return { ...model, actors: model.actors.map(a => a.id === actor.id ? actor : a) }
}

// Match the show renderer's linear path, including its hold before the first key.
export function actorPose(actor: Actor, time: number): Transform {
  const keys = actor.path ?? []
  const i = Math.max(0, keys.findLastIndex(k => k.at <= time))
  const a = keys[i] ?? { at: 0, x: 0 }, b = keys[i + 1] ?? a
  const t = b.at > a.at ? Math.max(0, (time - a.at) / (b.at - a.at)) : 0
  const axis = (key: 'x' | 'y' | 'z' | 'yaw') => (a[key] ?? 0) * (1 - t) + (b[key] ?? 0) * t
  return { position: [axis('x'), axis('y'), axis('z')], rotation: [0, axis('yaw'), 0], scale: [1, 1, 1] }
}

export function transform(model: Model, id: string, time: number, value: Transform, autoKey: boolean): Model {
  const actor = model.actors.find(a => a.id === id)
  if (actor) {
    check(editable(model, id, time, autoKey), 'edit between actor keys')
    const [x, y, z] = value.position
    const yaw = value.rotation[1]
    let path = actor.path ?? []
    const at = !autoKey && path.length < 2 ? path[0]?.at ?? 0 : time
    if (!path.length && at > 0) path = [{ at: 0, x: 0 }]
    return replaceActor(model, { ...actor, path: put(path, { at, x, y, z, yaw }) })
  }
  const item = model.objects.find(o => o.id === id)
  check(item && editable(model, id, time, autoKey), 'edit between keys')
  const { position, rotation, scale } = value
  const next = { position, rotation, scale }
  poseFields(next, true, .0001)
  let keys = item.keys ?? []
  if (!autoKey && !keys.some(k => k.at === time)) return replace(model, { ...item, ...next })
  // Keep the original pose at zero on the first animated gesture. Replacing
  // a key retains its outgoing interpolation, as does splitting a hold.
  if (time > 0 && !keys.length) keys = [{ at: 0, ...pose(item, 0) }]
  const interpolation = keys.findLast(k => k.at <= time)?.interpolation
  return replace(model, { ...item, keys: put(keys, { at: time, ...next, ...(interpolation && { interpolation }) }) })
}

export function setShot(model: Model, shot: Shot, autoKey: boolean): Model {
  check(editable(model, '', shot.at, autoKey), 'edit between keys')
  if (!autoKey && model.shots.length === 1) return { ...model, shots: [{ ...shot, at: model.shots[0]!.at }] }
  return { ...model, shots: put(model.shots, shot) }
}

export function toggleKey(model: Model, id: string, time: number): Model {
  if (id === '') {
    const shots = model.shots.filter(k => k.at !== time)
    check(shots.length, 'last camera key')
    return shots.length === model.shots.length ? setShot(model, camera(model, time), true) : { ...model, shots }
  }
  const actor = model.actors.find(a => a.id === id)
  if (actor) {
    if (actor.path?.some(k => k.at === time)) {
      return replaceActor(model, { ...actor, path: actor.path.filter(k => k.at !== time) })
    }
    return transform(model, id, time, actorPose(actor, time), true)
  }
  const item = model.objects.find(o => o.id === id)
  check(item, 'object')
  const keys = item.keys ?? []
  if (keys.some(k => k.at === time)) return replace(model, { ...item, keys: keys.filter(k => k.at !== time) })
  return transform(model, id, time, pose(item, time), true)
}

export function descendants(model: Model, id: string) {
  const result = new Set<string>([id])
  const children = new Map<string, string[]>()
  for (const item of model.objects) if (item.parent) {
    const list = children.get(item.parent) ?? []
    list.push(item.id)
    children.set(item.parent, list)
  }
  for (const key of result) for (const child of children.get(key) ?? []) result.add(child)
  return result
}

export function availableId(model: Model, base: string) {
  const ids = new Set([...model.objects, ...model.actors].map(o => o.id))
  let id = base, n = 1
  while (ids.has(id)) id = base + '-' + (++n)
  return id
}

export function duplicate(model: Model, id: string): [Model, string] {
  const actor = model.actors.find(a => a.id === id)
  const shift = (x: number) => x > 999999 ? x - 1 : x + 1
  if (actor) {
    const next = availableId(model, 'actor')
    const path = (actor.path?.length ? actor.path : [{ at: 0, x: 0 }]).map(k => ({ ...k, x: shift(k.x) }))
    return [{ ...model, actors: [...model.actors, { ...actor, id: next, path }] }, next]
  }
  const branch = descendants(model, id)
  const copies = model.objects.filter(o => branch.has(o.id))
  const ids = new Set([...model.objects, ...model.actors].map(o => o.id))
  const mapping = new Map<string, string>()
  const counters = new Map<string, number>()
  for (const item of copies) {
    let n = counters.get(item.kind) ?? 2, next = item.kind + '-' + n
    while (ids.has(next)) next = item.kind + '-' + (++n)
    counters.set(item.kind, n + 1)
    ids.add(next)
    mapping.set(item.id, next)
  }
  // Copy the whole branch, moving only its root. Reuse immutable GLB data.
  const offset = ([x, y, z]: Vec3): Vec3 => [shift(x), y, z]
  const objects = copies.map(item => {
    const copy = { ...item, id: mapping.get(item.id)! }
    if (copy.name) copy.name = copy.name.slice(0, 94) + ' ' + copy.id.split('-').at(-1)
    if (item.parent) copy.parent = mapping.get(item.parent) ?? item.parent
    if (item.id === id) {
      copy.position = offset(item.position)
      if (item.keys) copy.keys = item.keys.map(k => ({ ...k, position: offset(k.position) }))
    }
    return copy
  })
  return [{ ...model, objects: [...model.objects, ...objects] }, mapping.get(id)!]
}

const labels = {
  box: ['Caja', 'Box'], sphere: ['Esfera', 'Sphere'], torus: ['Toro', 'Torus'], cylinder: ['Cilindro', 'Cylinder'],
  cone: ['Cono', 'Cone'], plane: ['Plano', 'Plane'], group: ['Grupo', 'Group'], light: ['Luz puntual', 'Point light'],
  model: ['Modelo', 'Model'], particles: ['Partículas', 'Particles'],
} as const
export function title(item: Item) {
  const suffix = item.id.match(/-(\d+)$/)?.[1]
  return item.name || kindName(item.kind) + (suffix ? ' ' + suffix : '')
}
export function kindName(kind: Kind) {
  const [es, en] = labels[kind]
  return l(es, en)
}

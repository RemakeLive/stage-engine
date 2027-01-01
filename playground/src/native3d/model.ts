// Data only. This small subset travels as regular Stage layer props, including
// through undo, JSON and export. No editor cursor, camera override or code here.
export type Vec3 = [number, number, number]
export type Transform = { position: Vec3; rotation: Vec3; scale: Vec3 }
export type Key = Transform & { at: number; interpolation?: 'linear' | 'smooth' | 'hold' }
export type Shot = { at: number; from: Vec3; to: Vec3; fov: number; cut?: boolean }
export const kinds = ['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'group', 'light'] as const
export type Kind = typeof kinds[number]
export type Item = {
  id: string; kind: Kind; name?: string; parent?: string; visible?: boolean
  position: Vec3; rotation?: Vec3; scale?: Vec3; keys?: Key[]
  color?: string; intensity?: number; material?: { roughness?: number; metalness?: number }
}
export type Model = {
  actors: []; shots: Shot[]; objects: Item[]; background: string
  lighting: { exposure?: number; fill?: number; fog?: number }
}
export const maxObjects = 256
export const maxLights = 8
const maxKeys = 1024

export function initialModel(): Model {
  return {
    actors: [], background: '#d2e0ed', lighting: { exposure: 1, fill: .74 },
    shots: [{ at: 0, from: [5, 4, 8], to: [0, .72, 0], fov: 34 }],
    objects: [
      { id: 'box', parent: 'group', kind: 'box', position: [0, 1.08, 0], scale: [1.8, 1.8, 1.8], color: '#324572' },
      { id: 'sphere', parent: 'group', kind: 'sphere', position: [1.75, .86, .65], scale: [1.36, 1.36, 1.36], color: '#ffb342' },
      { id: 'torus', parent: 'group', kind: 'torus', position: [-1.95, 1.38, .15], rotation: [0, 35, 0], scale: [2.4, 2.4, 2.4], color: '#ea603e' },
      { id: 'group', kind: 'group', position: [0, 0, 0] },
      { id: 'cylinder', kind: 'cylinder', position: [0, .09, 0], scale: [6.6, .18, 6.6], color: '#e9ddd3' },
      { id: 'plane', kind: 'plane', position: [0, .02, 0], rotation: [-90, 0, 0], scale: [300, 300, 1], color: '#7a879f' },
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
function poseFields(item: Record<string, unknown>, key = false) {
  check(vec(item.position) && (!key && item.rotation === undefined || vec(item.rotation))
    && (!key && item.scale === undefined || vec(item.scale, .001, 1000)), 'transform')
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

// Validate before either the host viewport or the player sees a native layer.
// Do not accept arbitrary stage-characters options, bindings, models or URLs.
export function validateModel(value: unknown, duration: number): Model {
  fields(value, ['actors', 'objects', 'shots', 'background', 'lighting'])
  check(Number.isFinite(duration) && duration >= 0 && Array.isArray(value.actors) && !value.actors.length
    && color(value.background) && Array.isArray(value.objects) && value.objects.length <= maxObjects, 'layer')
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
      && kinds.includes(item.kind as Kind) && (item.parent === undefined || typeof item.parent === 'string' && item.parent)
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
        check(++keys <= 8192 && [undefined, 'linear', 'smooth', 'hold'].includes(key.interpolation as string), 'key')
        poseFields(key, true)
      })
    }
    items.set(item.id, item as Item)
  }
  for (const item of items.values()) {
    let p = item.parent, depth = 0
    while (p) {
      const group = items.get(p)
      check(++depth <= 8 && group?.kind === 'group', 'hierarchy')
      p = group.parent
    }
  }
  return value as Model
}

export function marks(model: Model, id: string): { at: number }[] {
  return id === '' ? model.shots : model.objects.find(o => o.id === id)?.keys ?? []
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
  if (!Number.isFinite(time) || time < 0 || (id && !model.objects.some(o => o.id === id))) return false
  const keys = marks(model, id)
  if (keys.some(k => k.at === time)) return true
  if (autoKey) return keys.length < maxKeys
  return id === '' ? keys.length === 1 : !keys.length || keys[0]!.at > time
}

function put<T extends { at: number }>(keys: T[], key: T): T[] {
  const result = keys.filter(k => k.at !== key.at)
  check(result.length < maxKeys, 'track length')
  result.push(key)
  return result.sort((a, b) => a.at - b.at)
}

export function replace(model: Model, item: Item): Model {
  return { ...model, objects: model.objects.map(o => o.id === item.id ? item : o) }
}

export function transform(model: Model, id: string, time: number, value: Transform, autoKey: boolean): Model {
  const item = model.objects.find(o => o.id === id)
  check(item && editable(model, id, time, autoKey), 'edit between keys')
  const { position, rotation, scale } = value
  const next = { position, rotation, scale }
  poseFields(next, true)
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
  const item = model.objects.find(o => o.id === id)
  check(item, 'object')
  const keys = item.keys ?? []
  if (keys.some(k => k.at === time)) return replace(model, { ...item, keys: keys.filter(k => k.at !== time) })
  return transform(model, id, time, pose(item, time), true)
}

export function descendants(model: Model, id: string) {
  const result = new Set<string>([id])
  for (const key of result) for (const child of model.objects) if (child.parent === key) result.add(child.id)
  return result
}

const labels = {
  box: ['Caja', 'Box'], sphere: ['Esfera', 'Sphere'], torus: ['Toro', 'Torus'], cylinder: ['Cilindro', 'Cylinder'],
  cone: ['Cono', 'Cone'], plane: ['Plano', 'Plane'], group: ['Grupo', 'Group'], light: ['Luz puntual', 'Point light'],
} as const
export function title(item: Item, es: boolean) {
  const suffix = item.id.match(/-(\d+)$/)?.[1]
  return item.name || kindName(item.kind, es) + (suffix ? ' ' + suffix : '')
}
export function kindName(kind: Kind, es: boolean) { return labels[kind][es ? 0 : 1] }

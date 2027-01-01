import * as T from 'three'
import type { Vec3 } from './pose.ts'
export interface VoxelPiece {
  id: string
  material: string
  position: Vec3
  size: Vec3
}
export interface VoxelPlan {
  version: 1
  kind: 'stage-voxel-composition'
  id: string
  name: string
  unit: 'block'
  origin: 'ground-center'
  palette: Record<string, { color: string; texture: string }>
  pieces: VoxelPiece[]
}
export interface VoxelBuild {
  plan: VoxelPlan
  start: number
  duration: number
}
export const MAX_VOXEL_PIECES = 1_000_000
const label = (s: unknown) => typeof s === 'string' && !!s.trim() && s.length <= 100
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const vector = (v: unknown): v is Vec3 =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100000)
export function parseVoxelPlan(value: unknown): VoxelPlan {
  if (
    !record(value) ||
    value.version !== 1 ||
    value.kind !== 'stage-voxel-composition' ||
    value.unit !== 'block' ||
    value.origin !== 'ground-center' ||
    !label(value.id) ||
    !label(value.name) ||
    !record(value.palette) ||
    !Array.isArray(value.pieces) ||
    !value.pieces.length ||
    value.pieces.length > MAX_VOXEL_PIECES ||
    Object.keys(value.palette).length > 256
  )
    throw Error('Invalid voxel plan')
  const palette = value.palette,
    ids = new Set<string>()
  let prev = -Infinity
  for (const [key, m] of Object.entries(palette))
    if (
      !/^[a-z][A-Za-z0-9-]{0,63}$/.test(key) ||
      !record(m) ||
      typeof m.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(m.color) ||
      m.texture !== `stage-pixel-${key}`
    )
      throw Error('Invalid voxel material')
  for (const p of value.pieces) {
    if (
      !record(p) ||
      typeof p.id !== 'string' ||
      !label(p.id) ||
      ids.has(p.id) ||
      typeof p.material !== 'string' ||
      !Object.hasOwn(palette, p.material) ||
      !vector(p.position) ||
      !vector(p.size) ||
      p.size.some((n) => n <= 0)
    )
      throw Error('Invalid voxel piece')
    ids.add(p.id)
    const y = p.position[1] - p.size[1] / 2
    if (y < -1e-5 || y < prev - 1e-5) throw Error('Invalid build order')
    prev = y
  }
  const { version, kind, id, name, unit, origin, pieces } = value
  return { version, kind, id, name, unit, origin, palette, pieces } as VoxelPlan
}
export function validateVoxelBuild(value: unknown): VoxelBuild {
  if (
    !record(value) ||
    typeof value.start !== 'number' ||
    !Number.isFinite(value.start) ||
    value.start < 0 ||
    value.start > 3600000 ||
    typeof value.duration !== 'number' ||
    !Number.isFinite(value.duration) ||
    value.duration < 1 ||
    value.duration + value.start > 3600000
  )
    throw Error('Invalid voxel timing')
  return { plan: parseVoxelPlan(value.plan), start: value.start, duration: value.duration }
}
export function revealCount(n: number, time: number, start: number, duration: number) {
  if (
    ![time, start, duration].every(Number.isFinite) ||
    start < 0 ||
    duration < 1 ||
    start + duration > 3600000
  )
    throw Error('Invalid voxel timing')
  return Math.max(0, Math.min(n, Math.floor(((time - start) / duration) * n)))
}
export function createVoxelReveal(plan: VoxelPlan, model: T.Object3D) {
  parseVoxelPlan(plan)
  const materials = new Map<string, T.Material>()
  model.traverse((o) => {
    if (o instanceof T.Mesh)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (materials.has(m.name) && materials.get(m.name) !== m)
          throw Error('Ambiguous voxel material ' + m.name)
        materials.set(m.name, m)
      }
  })
  const groups = new Map<string, { index: number; piece: VoxelPiece }[]>()
  plan.pieces.forEach((piece, index) => {
    const rows = groups.get(piece.material) ?? []
    rows.push({ index, piece })
    groups.set(piece.material, rows)
  })
  const prepared = [...groups].map(([key, rows]) => {
    const material = materials.get(plan.palette[key]!.texture)
    if (!material) throw Error('Missing voxel material ' + key)
    return { material, rows }
  })
  const total = plan.pieces.length,
    geometry = new T.BoxGeometry(),
    object = new T.Group(),
    batches: { mesh: T.InstancedMesh; rows: { index: number; piece: VoxelPiece }[] }[] = [],
    matrix = new T.Matrix4(),
    p = new T.Vector3(),
    s = new T.Vector3(),
    q = new T.Quaternion()
  for (const { material, rows } of prepared) {
    const mesh = new T.InstancedMesh(geometry, material, rows.length)
    rows.forEach(({ piece }, i) => {
      matrix.compose(p.fromArray(piece.position), q, s.fromArray(piece.size))
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingBox()
    mesh.computeBoundingSphere()
    mesh.count = 0
    mesh.castShadow = true
    mesh.receiveShadow = true
    object.add(mesh)
    batches.push({ mesh, rows })
  }
  return {
    object,
    seek(time: number, start: number, duration: number) {
      const n = revealCount(total, time, start, duration)
      for (const { mesh, rows } of batches) {
        let lo = 0,
          hi = rows.length
        while (lo < hi) {
          const mid = (lo + hi) >>> 1
          if (rows[mid]!.index < n) lo = mid + 1
          else hi = mid
        }
        mesh.count = lo
      }
      return n
    },
  }
}

// The timeline may mutate a plan in place or replace it with an equivalent
// document. Compare the loaded values without serializing the plan per draw.
export function sameVoxelPlan(a?: VoxelPlan, b?: VoxelPlan) {
  if (!a || !b) return a === b
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    a.version !== b.version ||
    a.kind !== b.kind ||
    a.origin !== b.origin ||
    a.unit !== b.unit ||
    !b.palette ||
    !Array.isArray(b.pieces) ||
    a.pieces.length !== b.pieces.length
  )
    return false
  const keys = Object.keys(a.palette)
  if (keys.length !== Object.keys(b.palette).length) return false
  for (const key of keys) {
    const x = a.palette[key]!,
      y = b.palette[key]
    if (!y || x.color !== y.color || x.texture !== y.texture) return false
  }
  for (let i = 0; i < a.pieces.length; i++) {
    const x = a.pieces[i]!,
      y = b.pieces[i]
    if (!y || x.id !== y.id || x.material !== y.material || y.size?.length !== 3 || y.position?.length !== 3)
      return false
    for (let j = 0; j < 3; j++) if (x.size[j] !== y.size[j] || x.position[j] !== y.position[j]) return false
  }
  return true
}

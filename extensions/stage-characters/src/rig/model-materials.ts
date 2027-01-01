import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

// IDs are local to one GLB's materials array. Names are presentation only.
export type MaterialId = `material:${number}`
export interface ColorPixels {
  format: 'rgba8-srgb'
  width: number
  height: number
  data: string
}
export interface MaterialEdit {
  color?: string
  roughness?: number
  metalness?: number
  baseColorTexture?: ColorPixels
}
export interface MaterialOverrides {
  version: 1
  slots: Record<MaterialId, MaterialEdit>
}
export interface ModelMaterial {
  id: MaterialId
  name: string
  color: string
  roughness: number
  metalness: number
  textured: boolean
}

export const MAX_TEXTURE_EDGE = 1024
export const MAX_TEXTURE_PIXELS = 2 * 1024 * 1024

function requireValue(value: unknown): asserts value {
  if (!value) throw Error('Invalid model material override')
}
function fields(value: unknown, allowed: string[]) {
  requireValue(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => allowed.includes(k)),
  )
}
function size(width: number, height: number) {
  requireValue([width, height].every((n) => Number.isInteger(n) && n > 0 && n <= MAX_TEXTURE_EDGE))
  return width * height * 4
}

/** Top-left first, straight alpha. Supply bytes from any deterministic recipe. */
export function colorPixels(
  width: number,
  height: number,
  pixels: Uint8Array | Uint8ClampedArray,
): ColorPixels {
  requireValue(
    (pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray) &&
      pixels.length === size(width, height),
  )
  let raw = ''
  for (let i = 0; i < pixels.length; i += 16384) raw += String.fromCharCode(...pixels.subarray(i, i + 16384))
  return { format: 'rgba8-srgb', width, height, data: btoa(raw) }
}
export function readColorPixels(texture: ColorPixels) {
  fields(texture, ['format', 'width', 'height', 'data'])
  const length = size(texture.width, texture.height)
  requireValue(
    texture.format === 'rgba8-srgb' &&
      typeof texture.data === 'string' &&
      texture.data.length === 4 * Math.ceil(length / 3),
  )
  const raw = atob(texture.data)
  requireValue(raw.length === length && btoa(raw) === texture.data)
  const pixels = new Uint8Array(length)
  for (let i = 0; i < length; i++) pixels[i] = raw.charCodeAt(i)
  return pixels
}

interface Document {
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: { children?: number[]; mesh?: number }[]
  meshes?: { primitives: { material?: number; mode?: number }[] }[]
  materials?: {
    name?: string
    extensions?: Record<string, unknown>
    pbrMetallicRoughness?: {
      baseColorFactor?: number[]
      roughnessFactor?: number
      metallicFactor?: number
      baseColorTexture?: { index: number }
    }
  }[]
}

// Only triangle surfaces referenced by the default scene are editable.
export function surfaceIndices(doc: Document) {
  const stack = [...(doc.scenes?.[doc.scene ?? 0]?.nodes ?? [])]
  const visited = new Set<number>(),
    used = new Set<number>()
  while (stack.length) {
    const index = stack.pop()!
    if (visited.has(index)) continue
    visited.add(index)
    const node = doc.nodes?.[index]
    if (!node) continue
    for (const child of node.children ?? []) stack.push(child)
    if (node.mesh === undefined) continue
    for (const primitive of doc.meshes?.[node.mesh]?.primitives ?? []) {
      if (primitive.material !== undefined && [4, 5, 6].includes(primitive.mode ?? 4))
        used.add(primitive.material)
    }
  }
  return [...used].sort((a, b) => a - b)
}

export function materialSlots(doc: Document): ModelMaterial[] {
  const slots: ModelMaterial[] = []
  for (const index of surfaceIndices(doc)) {
    const material = doc.materials?.[index]
    if (!material || material.extensions?.KHR_materials_unlit) continue
    const pbr = material.pbrMetallicRoughness
    const factor = pbr?.baseColorFactor ?? [1, 1, 1, 1]
    slots.push({
      id: `material:${index}`,
      name: typeof material.name === 'string' ? material.name : '',
      color: '#' + new THREE.Color().fromArray(factor).getHexString(),
      roughness: pbr?.roughnessFactor ?? 1,
      metalness: pbr?.metallicFactor ?? 1,
      textured: !!pbr?.baseColorTexture,
    })
  }
  return slots
}

function rows(value: MaterialOverrides) {
  fields(value, ['version', 'slots'])
  requireValue(
    value.version === 1 && value.slots && typeof value.slots === 'object' && !Array.isArray(value.slots),
  )
  const entries = Object.entries(value.slots)
  requireValue(entries.length <= 64)
  return entries
}
export function validateTextureBudget(items: { kind: string; materialOverrides?: MaterialOverrides }[]) {
  let pixels = 0
  for (const item of items) {
    if (item.materialOverrides === undefined) continue
    requireValue(item.kind === 'model')
    for (const [, edit] of rows(item.materialOverrides)) {
      const map = edit?.baseColorTexture
      if (map !== undefined) pixels += size(map.width, map.height) / 4
      requireValue(pixels <= MAX_TEXTURE_PIXELS)
    }
  }
}

export function validateOverrides(value: MaterialOverrides, slots: ModelMaterial[]) {
  const decoded = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const [id, edit] of rows(value)) {
    const slot = slots.find((s) => s.id === id)
    requireValue(slot)
    fields(edit, ['color', 'roughness', 'metalness', 'baseColorTexture'])
    requireValue(Object.keys(edit).length)
    if (edit.color !== undefined)
      requireValue(typeof edit.color === 'string' && /^#[a-f\d]{6}$/i.test(edit.color))
    for (const n of [edit.roughness, edit.metalness])
      if (n !== undefined) requireValue(Number.isFinite(n) && n >= 0 && n <= 1)
    if (edit.baseColorTexture !== undefined) {
      requireValue(slot.textured)
      decoded.set(id, readColorPixels(edit.baseColorTexture))
    }
  }
  return decoded
}

function replacement(source: THREE.Texture, pixels: ColorPixels, bytes: Uint8Array<ArrayBuffer>) {
  const map = new THREE.DataTexture(bytes, pixels.width, pixels.height)
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = source.flipY
  map.channel = source.channel
  map.wrapS = source.wrapS
  map.wrapT = source.wrapT
  map.minFilter = source.minFilter
  map.magFilter = source.magFilter
  map.generateMipmaps = source.generateMipmaps
  map.anisotropy = source.anisotropy
  map.offset.copy(source.offset)
  map.repeat.copy(source.repeat)
  map.center.copy(source.center)
  map.rotation = source.rotation
  map.matrixAutoUpdate = source.matrixAutoUpdate
  map.matrix.copy(source.matrix)
  map.needsUpdate = true
  return map
}

// Snapshot the scalar fields (including the immutable base64 strings). Do not
// stringify image data on each frame. Accept in-place edits from JS clients.
function same(a?: MaterialOverrides, b?: MaterialOverrides) {
  if (!a || !b) return a === b
  if (
    a.version !== b.version ||
    Object.keys(a.slots).length !== Object.keys(b.slots).length ||
    Object.keys(b).length !== 2
  )
    return false
  for (const [id, old] of Object.entries(a.slots)) {
    const next = b.slots[id as MaterialId]
    if (
      !next ||
      Object.keys(next).length !== Object.keys(old).length ||
      next.color !== old.color ||
      next.roughness !== old.roughness ||
      next.metalness !== old.metalness
    )
      return false
    const x = old.baseColorTexture,
      y = next.baseColorTexture
    if (!x || !y) {
      if (x !== y) return false
    } else if (
      x.data !== y.data ||
      x.width !== y.width ||
      x.height !== y.height ||
      x.format !== y.format ||
      Object.keys(y).length !== 4
    )
      return false
  }
  return true
}

type Surface = THREE.MeshStandardMaterial
// Retain only the material bindings, not the parser or its resource cache.
export function bindMaterials(root: THREE.Object3D, gltf: GLTF) {
  const slots = materialSlots(gltf.parser.json)
  const original = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  const ids = new Map<Surface, MaterialId>()
  const surfaces = new Map<MaterialId, THREE.Mesh[]>()
  const previews = new Map<MaterialId, HTMLImageElement>()
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of materials) {
      const index = gltf.parser.associations.get(material)?.materials
      if (index === undefined) continue
      const id: MaterialId = `material:${index}`
      // GLTFLoader splits triangle primitives, including unlit sky shells, into individual meshes.
      if (!Array.isArray(mesh.material)) {
        if (!surfaces.has(id)) surfaces.set(id, [])
        surfaces.get(id)!.push(mesh)
      }
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      ids.set(material, id)
      original.set(mesh, mesh.material)
      if (material.map?.image) previews.set(id, material.map.image as HTMLImageElement)
    }
  })
  const copies = new Map<Surface, Surface>()
  const textures = new Set<THREE.Texture>()
  let current: MaterialOverrides | undefined
  function reset() {
    for (const [mesh, material] of original) mesh.material = material
    for (const copy of copies.values()) copy.dispose()
    for (const texture of textures) texture.dispose()
    copies.clear()
    textures.clear()
    current = undefined
  }
  function update(value?: MaterialOverrides) {
    if (same(current, value)) return
    if (value === undefined) {
      reset()
      return
    }
    const decoded = validateOverrides(value, slots)
    const pending = new Set(Object.keys(value.slots))
    for (const [material, id] of ids) {
      if (value.slots[id]?.baseColorTexture) requireValue(material.map)
      pending.delete(id)
    }
    requireValue(!pending.size)
    reset()
    try {
      const snapshot: MaterialOverrides = { version: 1, slots: {} }
      for (const [key, row] of rows(value)) {
        const edit = { ...row }
        if (row.baseColorTexture) edit.baseColorTexture = { ...row.baseColorTexture }
        snapshot.slots[key as MaterialId] = edit
      }
      for (const [material, id] of ids) {
        const change = snapshot.slots[id]
        if (!change) continue
        const copy = material.clone()
        // Three.clone() does not preserve our optional voxel surface hooks.
        copy.onBeforeCompile = material.onBeforeCompile
        copy.customProgramCacheKey = material.customProgramCacheKey
        copies.set(material, copy)
        if (change.color !== undefined) copy.color.set(change.color)
        if (change.roughness !== undefined) copy.roughness = change.roughness
        if (change.metalness !== undefined) copy.metalness = change.metalness
        if (change.baseColorTexture) {
          const map = replacement(material.map!, change.baseColorTexture, decoded.get(id)!)
          textures.add(map)
          copy.map = map
        }
      }
      const select = (m: THREE.Material) => copies.get(m as Surface) ?? m
      for (const [mesh, material] of original)
        mesh.material = Array.isArray(material) ? material.map(select) : select(material)
      current = snapshot
    } catch (error) {
      reset()
      throw error
    }
  }
  function surface(id: MaterialId) {
    const meshes = surfaces.get(id)
    if (meshes?.length) return { root, meshes }
  }
  return { update, reset, slots, surface, preview: (id: MaterialId) => previews.get(id) }
}

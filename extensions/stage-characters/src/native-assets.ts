import { modelClips, validateModelAnimation, type AnimationSource } from './rig/model-animation.ts'
import { decodeGLB, encodeGLB, type SceneObject } from './rig/compositor.ts'
import { materialSlots, validateOverrides, type MaterialOverrides } from './rig/model-materials.ts'
import { outdoorSlotsFromDocument } from './rig/outdoors.ts'

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid or unsupported embedded Stage 3D asset')
}

function bytes(encoded: string) {
  const data = atob(encoded)
  check(btoa(data) === encoded)
  return Uint8Array.from(data, c => c.charCodeAt(0))
}

// Read dimensions before passing embedded images to the browser decoder.
function imagePixels(image: Uint8Array, mime: string) {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength)
  const dimensions = (width: number, height: number) => {
    check(width > 0 && height > 0 && width <= 4096 && height <= 4096)
    return width * height
  }
  if (mime === 'image/png') {
    check(view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452)
    return dimensions(view.getUint32(16), view.getUint32(20))
  }
  if (mime === 'image/jpeg') {
    check(view.getUint16(0) === 0xffd8)
    for (let at = 2; at + 9 < image.length;) {
      check(image[at++] === 0xff)
      while (image[at] === 0xff) at++
      const marker = image[at++]!
      if ([0xc0, 0xc1, 0xc2].includes(marker)) return dimensions(view.getUint16(at + 5), view.getUint16(at + 3))
      const length = view.getUint16(at)
      check(marker !== 0xda && length >= 2)
      at += length
    }
  }
  if (mime === 'image/webp') {
    check(view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250)
    const tag = view.getUint32(12)
    if (tag === 0x56503858) return dimensions((view.getUint32(23, true) >>> 8) + 1, (view.getUint32(26, true) >>> 8) + 1)
    if (tag === 0x56503820) return dimensions(view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383)
    if (tag === 0x5650384c) {
      const packed = view.getUint32(21, true)
      return dimensions((packed & 16383) + 1, ((packed >>> 14) & 16383) + 1)
    }
  }
  throw Error('Unsupported embedded texture')
}

type BufferSlice = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }
type AccessorRange = { bufferView: number; byteOffset?: number }
type Accessor = {
  type: string; componentType: number; count: number; normalized?: boolean
  bufferView?: number; byteOffset?: number
  sparse?: { count: number; indices: AccessorRange & { componentType: number }; values: AccessorRange }
}
type GLB = Parameters<typeof materialSlots>[0] & {
  asset: { version: string }
  images?: { uri?: string; bufferView?: number; mimeType?: string }[]
  buffers?: { byteLength: number }[]
  bufferViews?: BufferSlice[]
  accessors?: Accessor[]
}

const componentBytes = new Map([[5120, 1], [5121, 1], [5122, 2], [5123, 2], [5125, 4], [5126, 4]])
const widths = new Map([['SCALAR', 1], ['VEC2', 2], ['VEC3', 3], ['VEC4', 4], ['MAT2', 4], ['MAT3', 9], ['MAT4', 16]])

// Check the exact typed-array ranges the loader will construct, before a
// malformed file can enter the document, history or autosave.
function checkAccessor(a: Accessor, slices: BufferSlice[], bin: DataView) {
  const bytes = componentBytes.get(a.componentType), width = widths.get(a.type)
  check(bytes && width && (a.normalized === undefined || a.normalized === false || (a.normalized === true && bytes < 4)))
  // Three reads matrices as contiguous components, without column padding.
  if (a.type.startsWith('MAT')) check(Math.sqrt(width) * bytes % 4 === 0)
  function range(index: number, offset = 0, count: number, unit: number, size: number, sparse = false) {
    const slice = slices[index]
    check(Number.isSafeInteger(index) && slice && Number.isSafeInteger(offset) && offset >= 0 &&
      offset % unit === 0 && (slice.byteOffset ?? 0) % unit === 0)
    const stride = slice.byteStride
    if (stride === undefined || stride === size) {
      check((!sparse || stride === undefined) && offset + count * size <= slice.byteLength)
    } else {
      // An InterleavedBuffer reads the complete last stride too.
      check(!sparse && offset % stride + size <= stride &&
        (Math.floor(offset / stride) + count) * stride <= slice.byteLength)
    }
    return (slice.byteOffset ?? 0) + offset
  }
  if (a.bufferView === undefined) check(a.byteOffset === undefined)
  else range(a.bufferView, a.byteOffset, a.count, bytes, width * bytes)
  if (a.sparse === undefined) return
  const { count, indices, values } = a.sparse
  check(width <= 4 && Number.isSafeInteger(count) && count > 0 && count <= a.count)
  const unit = componentBytes.get(indices.componentType)
  check(unit && [5121, 5123, 5125].includes(indices.componentType))
  const start = range(indices.bufferView, indices.byteOffset, count, unit, unit, true)
  range(values.bufferView, values.byteOffset, count, bytes, width * bytes, true)
  let previous = -1
  for (let i = 0; i < count; i++) {
    const at = start + i * unit
    const index = unit === 1 ? bin.getUint8(at) : unit === 2 ? bin.getUint16(at, true) : bin.getUint32(at, true)
    check(index > previous && index < a.count)
    previous = index
  }
}

function inspect(data: ArrayBuffer) {
  const view = new DataView(data)
  const length = view.getUint32(12, true)
  const gltf: GLB = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(data, 20, length)))
  check(gltf.asset?.version === '2.0' && gltf.scenes?.[gltf.scene ?? 0] && length % 4 === 0)
  // Loader metadata is copied to Three's userData. Reserve editor identities,
  // and keep all resource references inside the BIN chunk or raster data URLs.
  function inspectFields(value: unknown, depth = 0) {
    if (!value || typeof value !== 'object') return
    check(depth < 64)
    for (const [key, child] of Object.entries(value)) {
      check(!['__proto__', 'prototype', 'constructor', 'stageObjectId', 'shaders', 'programs'].includes(key))
      if (key === 'uri') check(typeof child === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(child))
      inspectFields(child, depth + 1)
    }
  }
  inspectFields(gltf)
  const start = 28 + length
  const bin = gltf.buffers?.[0]?.byteLength ?? 0
  check((gltf.buffers?.length ?? 0) <= 1 && Number.isSafeInteger(bin) && bin >= 0)
  if (start - 8 !== data.byteLength || bin) {
    check(start <= data.byteLength && view.getUint32(start - 4, true) === 0x004e4942 &&
      view.getUint32(start - 8, true) === data.byteLength - start && bin <= data.byteLength - start)
  }
  for (const slice of gltf.bufferViews ?? []) {
    const offset = slice.byteOffset ?? 0
    check(slice.buffer === 0 && Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(slice.byteLength) &&
      slice.byteLength > 0 && offset + slice.byteLength <= bin)
    const stride = slice.byteStride
    check(stride === undefined || (Number.isInteger(stride) && stride >= 4 && stride <= 252 && stride % 4 === 0))
  }
  const binary = new DataView(data, bin ? start : 0, bin)
  let samples = 0, pixels = 0
  for (const accessor of gltf.accessors ?? []) {
    check(Number.isSafeInteger(accessor.count) && accessor.count > 0 && accessor.count <= 2_097_152)
    samples += accessor.count
    check(samples <= 16 * 1024 * 1024)
    checkAccessor(accessor, gltf.bufferViews ?? [], binary)
  }
  const nodes = gltf.nodes ?? []
  const parents = new Map<number, number>()
  nodes.forEach((node, parent) => {
    for (const id of node.children ?? []) {
      check(Number.isInteger(id) && nodes[id] && !parents.has(id))
      parents.set(id, parent)
    }
  })
  for (let i = 0; i < nodes.length; i++) {
    let id = i, depth = 0
    while (parents.has(id)) { check(++depth <= 96); id = parents.get(id)! }
  }
  for (const image of gltf.images ?? []) {
    if (image.uri !== undefined) {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(image.uri)
      check(match && image.bufferView === undefined)
      pixels += imagePixels(bytes(image.uri.slice(match[0].length)), match[1]!)
    } else {
      const slice = gltf.bufferViews?.[image.bufferView!]
      check(slice && image.mimeType)
      pixels += imagePixels(new Uint8Array(data, start + (slice.byteOffset ?? 0), slice.byteLength), image.mimeType)
    }
  }
  return {
    pixels, samples, nodes: nodes.length, slots: materialSlots(gltf), clips: modelClips(gltf as AnimationSource),
    outdoor: outdoorSlotsFromDocument(gltf),
    names: new Set(gltf.materials?.map(m => m.name)),
  }
}

// Key by immutable encoded bytes, never by the mutable project object. Studio
// clones its JSON for undo, so a WeakMap alone would re-decode every GLB on
// every scalar edit. Retain only bounded metadata, no GPU resources or URLs.
type Info = ReturnType<typeof inspect> & { overrides?: MaterialOverrides; overrideBytes?: number }
const assets = new Map<string, { value: Info | number; size: number }>()
let characters = 0
export function clearAssetCache() {
  assets.clear()
  characters = 0
}

function remember(encoded: string, value: Info | number) {
  const previous = assets.get(encoded)
  if (previous) {
    assets.delete(encoded)
    characters -= previous.size
  }
  const size = encoded.length + (typeof value === 'number' ? 0 : value.overrideBytes ?? 0)
  while (assets.size >= 2048 || characters + size > 64 * 1024 * 1024) {
    const oldest = assets.keys().next().value!
    characters -= assets.get(oldest)!.size
    assets.delete(oldest)
  }
  assets.set(encoded, { value, size })
  characters += size
}

export function encodeNativeGLB(buffer: ArrayBuffer) {
  const encoded = encodeGLB(buffer)
  remember(encoded, inspect(buffer))
  return encoded
}

function modelInfo(encoded: string): Info {
  const cached = assets.get(encoded)?.value
  return typeof cached === 'object' ? cached : inspect(decodeGLB(encoded))
}

// Includes unlit domes. Give the inspector a copy so selection edits cannot
// mutate the surface metadata used to validate subsequent history entries.
export function outdoorSlots(encoded: string) {
  const info = modelInfo(encoded)
  remember(encoded, info)
  return info.outdoor.map(slot => ({ ...slot }))
}

export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) &&
    sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** Apply totals per instance, including repeated models. */
export function assetBudget() {
  let pixels = 0, samples = 0, nodes = 0
  return {
    skin(source: string) {
      const prefix = 'data:image/png;base64,'
      check(typeof source === 'string' && source.startsWith(prefix) && source.length <= 4 * 1024 * 1024)
      const cached = assets.get(source)?.value
      const count = typeof cached === 'number' ? cached : imagePixels(bytes(source.slice(prefix.length)), 'image/png')
      remember(source, count)
      pixels += count
      check(pixels <= 64 * 1024 * 1024)
    },
    model(item: SceneObject) {
      const encoded = item.glb!
      const info = modelInfo(encoded)
      if (item.animation !== undefined) {
        check(!item.voxel)
        validateModelAnimation(item.animation, info.clips)
      }
      pixels += info.pixels
      samples += info.samples
      nodes += info.nodes
      check(pixels <= 64 * 1024 * 1024 && samples <= 16 * 1024 * 1024 && nodes <= 65536)
      if (item.voxel) for (const piece of item.voxel.plan.pieces) {
        check(info.names.has(item.voxel.plan.palette[piece.material]!.texture))
      }
      if (item.materialOverrides !== undefined && !sameData(info.overrides, item.materialOverrides)) {
        validateOverrides(item.materialOverrides, info.slots)
        const snapshot = JSON.stringify(item.materialOverrides)
        info.overrides = JSON.parse(snapshot)
        info.overrideBytes = snapshot.length
      }
      remember(encoded, info)
    },
  }
}

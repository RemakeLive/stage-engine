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

export function requireValue(value: unknown): asserts value {
  if (!value) throw Error('Invalid model material override')
}
export function fields(value: unknown, allowed: string[]) {
  requireValue(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => allowed.includes(k)),
  )
}
export function size(width: number, height: number) {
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

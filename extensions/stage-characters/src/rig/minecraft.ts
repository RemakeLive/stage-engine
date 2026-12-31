import * as THREE from 'three'
import { inferModelType, loadSkinToCanvas } from 'skinview-utils'
import type { Joint, Limb, Vec3 } from './pose.ts'
import { Skeleton, type RestJoints } from './skeleton.ts'

/** Skin pixels to scene units. 32 pixels stand as tall as a five-stud Roblox character. */
export const PIXEL = 5 / 32

export interface MinecraftBody { slim?: boolean; /** Knees, elbows, wrists and ankles. The game's own model has none. */ bend?: boolean }

interface Box { size: Vec3; at: Vec3; uv: [number, number]; layer: [number, number]; grow: number; bones: Joint[] }

/** Heights in pixels where a limb bends, and the bones above, between and below. */
const cuts: Partial<Record<Joint, number>> = { torso: 14, foreR: 18, foreL: 18, handR: 14, handL: 14, shinR: 6, shinL: 6, footR: 2, footL: 2 }
const soft: Partial<Record<Joint, number>> = { torso: 2, foreR: 1.5, foreL: 1.5, shinR: 1.5, shinL: 1.5, handR: .75, handL: .75, footR: .75, footL: .75 }

function boxes(slim: boolean, bend: boolean): Box[] {
  const w = slim ? 3 : 4, x = 4 + w / 2
  const chain = (...bones: Joint[]) => bend ? bones : bones.slice(0, 1)
  return [
    { size: [8, 8, 8], at: [0, 28, 0], uv: [0, 0], layer: [32, 0], grow: .5, bones: ['head'] },
    { size: [8, 12, 4], at: [0, 18, 0], uv: [16, 16], layer: [16, 32], grow: .25, bones: ['torso'] },
    { size: [w, 12, 4], at: [-x, 18, 0], uv: [40, 16], layer: [40, 32], grow: .25, bones: chain('armR', 'foreR', 'handR') },
    { size: [w, 12, 4], at: [x, 18, 0], uv: [32, 48], layer: [48, 48], grow: .25, bones: chain('armL', 'foreL', 'handL') },
    { size: [4, 12, 4], at: [-2, 6, 0], uv: [0, 16], layer: [0, 32], grow: .25, bones: chain('legR', 'shinR', 'footR') },
    { size: [4, 12, 4], at: [2, 6, 0], uv: [16, 48], layer: [0, 48], grow: .25, bones: chain('legL', 'shinL', 'footL') },
  ]
}

const smooth = (value: number) => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t) }

/** One box with rows of vertices to bend, the texture layout of a skin and up to two bones per vertex. */
function part({ size: [w, h, d], at, uv, layer, grow, bones }: Box, outer: boolean, index: (joint: Joint) => number) {
  const extra = outer ? grow * 2 : 0
  const geometry = new THREE.BoxGeometry(w + extra, h + extra, d + extra, 1, 24, 1)
  const [u, v] = outer ? layer : uv
  // Faces in the order of BoxGeometry: +x, -x, +y, -y, +z, -z. Each one is [left, top, width, height] in skin pixels.
  const faces = [[u + d + w, v + d, d, h], [u, v + d, d, h], [u + d, v, w, d], [u + d + w, v, w, d], [u + d, v + d, w, h], [u + d * 2 + w, v + d, w, h]] as const
  const position = geometry.attributes.position!, normal = geometry.attributes.normal!, map = geometry.attributes.uv!
  const skinIndex = new Uint16Array(position.count * 4), skinWeight = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i++) {
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)]
    const face = n[0]! > .5 ? 0 : n[0]! < -.5 ? 1 : n[1]! > .5 ? 2 : n[1]! < -.5 ? 3 : n[2]! > .5 ? 4 : 5
    const [left, top, width, height] = faces[face]!
    const down = face === 3 ? map.getY(i) : 1 - map.getY(i)
    map.setXY(i, (left + map.getX(i) * width) / 64, 1 - (top + down * height) / 64)
    const y = position.getY(i) + at[1]
    let bone = 0
    while (bone < bones.length - 1 && y < cuts[bones[bone + 1]!]! + soft[bones[bone + 1]!]!) bone++
    const cut = cuts[bones[bone]!]!, blend = bone ? smooth((cut + soft[bones[bone]!]! - y) / (2 * soft[bones[bone]!]!)) : 1
    skinIndex.set([index(bones[bone]!), index(bones[Math.max(0, bone - 1)]!)], i * 4)
    skinWeight.set([blend, 1 - blend], i * 4)
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4))
  return geometry.translate(...at).scale(PIXEL, PIXEL, PIXEL)
}

export function minecraftJoints(slim = false, bend = true) {
  const x = slim ? 5.5 : 6, px = (...place: Vec3) => place.map(value => value * PIXEL) as Vec3
  const rest: RestJoints = { root: px(0, 12, 0), torso: px(0, bend ? 14 : 12, 0), head: px(0, 24, 0), armR: px(-x, 22, 0), armL: px(x, 22, 0), legR: px(-2, 12, 0), legL: px(2, 12, 0) }
  if (bend) Object.assign(rest, { foreR: px(-x, 18, 0), foreL: px(x, 18, 0), handR: px(-x, 14, 0), handL: px(x, 14, 0), shinR: px(-2, 6, 0), shinL: px(2, 6, 0), footR: px(-2, 2, 0), footL: px(2, 2, 0) })
  const tips: Record<Limb, Vec3> = { armR: px(-x, 12, 0), armL: px(x, 12, 0), legR: px(-2, 0, 0), legL: px(2, 0, 0) }
  return { rest, tips }
}

/** The rigged body without a texture. It needs no browser, so tests can check the weights. */
export function minecraftBody({ slim = false, bend = true }: MinecraftBody = {}) {
  const { rest, tips } = minecraftJoints(slim, bend)
  const skeleton = new Skeleton(rest, tips)
  const names = Object.keys(skeleton.bones) as Joint[]
  const shared = new THREE.Skeleton(names.map(name => skeleton.bones[name]!))
  const shapes = boxes(slim, bend)
  const build = (outer: boolean) => shapes.map(box => {
    const mesh = new THREE.SkinnedMesh(part(box, outer, joint => names.indexOf(joint)), new THREE.MeshStandardMaterial({ roughness: 1 }))
    mesh.bind(shared, new THREE.Matrix4())
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  })
  return { skeleton, shapes, base: build(false), layers: build(true) }
}

/** Dresses the body in a 64×64 or 64×32 skin. Thin arms are detected unless `slim` is given. */
export function minecraft(skin: HTMLImageElement | HTMLCanvasElement, options: MinecraftBody = {}) {
  const canvas = document.createElement('canvas')
  loadSkinToCanvas(canvas, skin)
  const slim = options.slim ?? inferModelType(canvas) === 'slim'
  const body = minecraftBody({ slim, bend: options.bend })
  const map = new THREE.CanvasTexture(canvas)
  map.magFilter = map.minFilter = THREE.NearestFilter
  map.generateMipmaps = false
  map.colorSpace = THREE.SRGBColorSpace
  const pixels = canvas.getContext('2d')!, scale = canvas.width / 64
  const inner = new THREE.MeshStandardMaterial({ map, roughness: 1 }), outer = new THREE.MeshStandardMaterial({ map, roughness: 1, alphaTest: .5, side: THREE.DoubleSide })
  for (const mesh of body.base) mesh.material = inner
  body.layers.forEach((mesh, i) => {
    mesh.material = outer
    const { layer: [u, v], size: [w, h, d] } = body.shapes[i]!
    // An empty layer would only bleed the unused corners of its texture.
    const used = ([x, y, width, height]: number[]) => pixels.getImageData(x! * scale, y! * scale, width! * scale, height! * scale).data.some((value, at) => at % 4 === 3 && value > 127)
    mesh.visible = used([u + d, v, w * 2, d]) || used([u, v + d, 2 * (w + d), h])
  })
  return { ...body, slim, dispose() { map.dispose(); inner.dispose(); outer.dispose(); for (const mesh of [...body.base, ...body.layers]) mesh.geometry.dispose(); body.base[0]!.skeleton.dispose() } }
}

/** An original skin, so that the examples need no player's texture. */
export function sampleSkin() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const draw = canvas.getContext('2d')!
  const fill = (color: string, ...rects: Array<[number, number, number, number]>) => { draw.fillStyle = color; for (const rect of rects) draw.fillRect(...rect) }
  fill('#d9a07a', [0, 0, 32, 16], [40, 16, 16, 16], [32, 48, 16, 16])
  fill('#3a2a3f', [8, 0, 8, 8], [0, 8, 8, 5], [16, 8, 16, 7], [8, 8, 8, 2])
  fill('#f7f3ea', [9, 12, 2, 1], [13, 12, 2, 1]); fill('#2f6f73', [10, 12, 1, 1], [13, 12, 1, 1]); fill('#a8644c', [11, 14, 2, 1])
  fill('#e0683f', [16, 16, 24, 16], [40, 16, 16, 9], [32, 48, 16, 9]); fill('#f4c65a', [16, 25, 24, 2]); fill('#b94e2c', [23, 20, 2, 5])
  fill('#2f4a63', [0, 16, 16, 16], [16, 48, 16, 16]); fill('#263c51', [0, 26, 16, 1], [16, 58, 16, 1]); fill('#f0ede4', [0, 29, 16, 3], [16, 61, 16, 3])
  return canvas
}

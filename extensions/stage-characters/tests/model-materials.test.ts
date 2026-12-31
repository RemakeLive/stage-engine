import { expect, test, vi } from 'vitest'
import * as T from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import {
  bindMaterials,
  colorPixels,
  readColorPixels,
  validateTextureBudget,
  type MaterialOverrides,
} from '../src/rig/model-materials.ts'
import { encodeGLB, listModelMaterials } from '../src/rig/compositor.ts'
import { fromCatalog } from '../src/project.ts'

const gltf = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }, { nodes: [1] }],
  nodes: [{ mesh: 0 }, { mesh: 1 }],
  meshes: [
    { primitives: [{ material: 0 }, { material: 1 }, { material: 2 }] },
    { primitives: [{ material: 3 }] },
  ],
  materials: [
    { name: 'Coat', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor: 0.3 } },
    { name: 'Coat' },
    { extensions: { KHR_materials_unlit: {} } },
    { name: 'Inactive' },
  ],
}
function model() {
  const json = new TextEncoder().encode(JSON.stringify(gltf))
  const bytes = new Uint8Array(20 + 4 * Math.ceil(json.length / 4))
  bytes.fill(32)
  const header = new DataView(bytes.buffer)
  ;[0x46546c67, 2, bytes.length, bytes.length - 20, 0x4e4f534a].forEach((x, i) =>
    header.setUint32(i * 4, x, true),
  )
  bytes.set(json, 20)
  return encodeGLB(bytes.buffer)
}
const baseColorTexture = colorPixels(1, 1, new Uint8Array([32, 47, 65, 255]))
const edit = (): MaterialOverrides => ({
  version: 1,
  slots: {
    'material:0': {
      color: '#998844',
      baseColorTexture: { ...baseColorTexture },
      roughness: 0,
      metalness: 0.2,
    },
  },
})
test('active standard surfaces use glTF material indices, even for duplicate names', () => {
  const slots = listModelMaterials(model())
  expect(slots.map((s) => s.id)).toEqual(['material:0', 'material:1'])
  expect(slots[0]).toMatchObject({ textured: true, roughness: 0.3, name: 'Coat' })
  expect(slots[1]).toMatchObject({ textured: false, name: 'Coat' })
})
test('open validates slot IDs, field allowlists and texture source before editor state changes', () => {
  const open = (materialOverrides: unknown) =>
    fromCatalog(
      {
        version: 1,
        name: 'Demo',
        width: 640,
        height: 360,
        background: '#ffffff',
        duration: 1000,
        props: {
          shots: [{ at: 0, from: [0, 2, 4], to: [0, 0, 0] }],
          actors: [],
          objects: [{ kind: 'model', id: 'a', position: [0, 0, 0], glb: model(), materialOverrides }],
        },
      },
      1000,
      'Demo',
    )
  expect(open(edit()).props.objects?.[0]?.materialOverrides).toEqual(edit())
  for (const value of [
    null,
    { version: 2, slots: {} },
    { version: 1, slots: {}, script: 'ignored' },
    ...['Coat', 'material:00', 'material:2', 'material:3', 'material:99', 'constructor'].map((id) => ({
      version: 1,
      slots: { [id]: { metalness: 1 } },
    })),
    { version: 1, slots: { 'material:1': { baseColorTexture } } },
    ...[
      { color: 'blue' },
      { metalness: 1.01 },
      { roughness: -1 },
      { shader: 'custom' },
      { baseColorTexture: 'https://invalid.example/' },
      { baseColorTexture: { ...baseColorTexture, data: 'bad' } },
      { baseColorTexture: { ...baseColorTexture, width: 1025 } },
      { baseColorTexture: { ...baseColorTexture, uri: 'x' } },
    ].map((row) => ({ version: 1, slots: { 'material:0': row } })),
  ])
    expect(() => open(value)).toThrow()
})
test('RGBA requires canonical bytes and the scene budget counts duplicates', () => {
  expect([...readColorPixels(baseColorTexture)]).toEqual([32, 47, 65, 255])
  expect(() => colorPixels(1, 1, new Uint8Array(3))).toThrow()
  expect(() => readColorPixels({ ...baseColorTexture, data: 'AAAAAA=A' })).toThrow()
  const item = { kind: 'model', materialOverrides: edit() }
  const texture = item.materialOverrides.slots['material:0']!.baseColorTexture!
  texture.width = texture.height = 1024
  expect(() => validateTextureBudget([item, item])).not.toThrow()
  expect(() => validateTextureBudget([item, item, item])).toThrow()
  expect(() => validateTextureBudget([{ ...item, kind: 'box' }])).toThrow()
})
test('shared meshes restore original references and release only owned resources exactly once', () => {
  const map = new T.Texture()
  map.channel = 1
  map.flipY = false
  map.repeat.set(2, 3)
  map.offset.set(0.4, 0.6)
  map.wrapS = T.RepeatWrapping
  const original = new T.MeshStandardMaterial({ map })
  const sibling = new T.MeshStandardMaterial({ map })
  const mesh = new T.Mesh(new T.BoxGeometry(), [original, sibling])
  const unedited = new T.Mesh(mesh.geometry, original)
  const linked = new T.Mesh(mesh.geometry, original)
  const scene = new T.Group().add(mesh, linked)
  const state = bindMaterials(scene, {
    scene,
    parser: {
      json: gltf,
      associations: new Map([
        [original, { materials: 0 }],
        [sibling, { materials: 1 }],
      ]),
    },
  } as unknown as GLTF)
  const releaseOriginal = vi.spyOn(original, 'dispose'),
    releaseMap = vi.spyOn(map, 'dispose')
  const data = edit()
  state.update(data)
  const copy = mesh.material[0]!
  expect(copy).not.toBe(original)
  expect(linked.material).toBe(copy)
  expect(copy.roughness).toBe(0)
  expect(copy.map).toMatchObject({
    channel: 1,
    flipY: false,
    wrapS: T.RepeatWrapping,
    colorSpace: T.SRGBColorSpace,
  })
  expect(copy.map!.repeat.toArray()).toEqual([2, 3])
  expect(mesh.material[1]).toBe(sibling)
  expect(unedited.material).toBe(original)
  expect(original.map).toBe(map)
  expect(original.color.getHexString()).toBe('ffffff')
  const release = vi.spyOn(copy, 'dispose'),
    releaseTexture = vi.spyOn(copy.map!, 'dispose')
  state.update(structuredClone(data))
  expect(mesh.material[0]).toBe(copy)
  data.slots['material:0']!.metalness = 2
  expect(() => state.update(data)).toThrow()
  expect(mesh.material[0]).toBe(copy)
  data.slots['material:0']!.metalness = 1
  data.slots['material:0']!.baseColorTexture!.data = 'AAAA/w=='
  state.update(data)
  expect(mesh.material[0]!.metalness).toBe(1)
  expect((mesh.material[0]!.map as T.DataTexture).image.data).toEqual(new Uint8Array([0, 0, 0, 255]))
  const second = vi.spyOn(mesh.material[0]!.map!, 'dispose')
  state.update(undefined)
  state.reset()
  expect(mesh.material[0]).toBe(original)
  expect(linked.material).toBe(original)
  expect(release).toHaveBeenCalledTimes(1)
  expect(releaseTexture).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(1)
  expect(releaseMap).not.toHaveBeenCalled()
  expect(releaseOriginal).not.toHaveBeenCalled()
})

import { expect, test, vi } from 'vitest'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bindModelAnimations } from '../src/rig/model-animation.ts'
import { fromCatalog, openProject } from '../src/project.ts'
import {
  createCompositor,
  decodeGLB,
  encodeGLB,
  listModelAnimations,
  type SceneObject,
} from '../src/rig/compositor.ts'

// A triangle with nonzero bind values, a translation clip and a morph clip.
// Deliberately duplicate the clip names to catch name-based selection.
function fixture(animated = true, variant: 'normal' | 'step' | 'inactive' | 'mixed' | 'bad-count' | 'bad-type' = 'normal') {
  const values: number[] = [], bufferViews: object[] = [], accessors: object[] = []
  function floats(type: 'SCALAR' | 'VEC3', data: number[], min?: number[], max?: number[]) {
    const bufferView = bufferViews.length
    const target = type === 'VEC3' && min ? 34962 : undefined
    bufferViews.push({ buffer: 0, byteOffset: 4 * values.length, byteLength: 4 * data.length, target })
    values.push(...data)
    accessors.push({ bufferView, componentType: 5126, count: data.length / (type === 'VEC3' ? 3 : 1), type, min, max })
    return bufferView
  }
  const position = floats('VEC3', [0,0,0, 1,0,0, 0,1,0], [0,0,0], [1,1,0])
  const target = floats('VEC3', [0,0,0, 0,0,0, 0,2,0], [0,0,0], [0,2,0])
  function clip(path: string, duration: number, output: number, loop?: boolean) {
    const step = variant === 'step' && path === 'translation'
    const input = floats('SCALAR', step ? [0, .4, duration] : [0, duration], [0], [duration])
    const channels = [{ sampler: 0, target: { node: 0, path } }]
    if (variant === 'inactive' || variant === 'mixed') {
      if (variant === 'inactive') channels.pop()
      channels.push({sampler: 0, target: {node: 1, path}})
    }
    return {
      name: 'Move',
      extras: loop === undefined ? undefined : { loop },
      samplers: [{ input, output, interpolation: step ? 'STEP' : 'LINEAR' }],
      channels,
    }
  }
  const animations = animated ? [
    clip('translation', 1, variant === 'bad-type' ? floats('SCALAR',[0,4]) :
      floats('VEC3', variant === 'step' || variant === 'bad-count' ? [0,0,0, 1,0,0, 4,0,0] : [0,0,0, 4,0,0])),
    clip('weights', 1.6, floats('SCALAR', [0, 1]), false),
  ] : undefined
  const bin = new Float32Array(values)
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }, {nodes:[1]}],
    nodes: [{ name: 'Wing', mesh: 0, translation: [2,0,0] }, {name:'Other',mesh:0}],
    meshes: [{ weights: [0.25], primitives: [{
      attributes: { POSITION: position }, material: 0, targets: [{ POSITION: target }],
    }] }],
    materials: [{ name: 'stage-pixel-stone' }],
    buffers: [{ byteLength: bin.byteLength }], accessors, bufferViews, animations,
  }))
  const size = Math.ceil(json.length / 4) * 4
  const bytes = new Uint8Array(28 + size + bin.byteLength)
  const header = new DataView(bytes.buffer)
  ;[0x46546c67, 2, bytes.length, size, 0x4e4f534a].forEach((v, i) => header.setUint32(4*i, v, true))
  bytes.fill(32, 20, 20 + size)
  bytes.set(json, 20)
  header.setUint32(20 + size, bin.byteLength, true)
  header.setUint32(24 + size, 0x004e4942, true)
  bytes.set(new Uint8Array(bin.buffer), 28 + size)
  return encodeGLB(bytes.buffer)
}

const glb = fixture()
const base: SceneObject = { id: 'bird', kind: 'model', position: [0,0,0], glb }
const motion = { clip: 0, enabled: true, loop: true, rate: 1, phaseMs: 0 }
const clips = [
  { index: 0, name: 'Move', durationMs: 1000, loop: true },
  { index: 1, name: 'Move', durationMs: 1600, loop: false },
]
const wing = (root: T.Object3D) => root.getObjectByName('Wing') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

function open(item: unknown) {
  return fromCatalog({
    version: 1, name: 'Bird', width: 640, height: 360, background: '#ffffff', duration: 4000,
    props: { actors: [], shots: [{ at: 0, from: [0,2,4], to: [0,0,0] }], objects: [item] },
  }, 4000, 'Bird')
}

test('serialized animation is opt-in, indexed, and preserves the original embedded model', async () => {
  expect(listModelAnimations(glb)).toEqual(clips)
  expect(listModelAnimations(fixture(false))).toEqual([])
  const item = { ...base, animation: { ...motion, clip: 1, loop: false, rate: -8, phaseMs: 86400000 } }
  const saved = JSON.stringify(open(item).document)
  expect(openProject(JSON.parse(saved)).props.objects).toEqual([item])
  const legacy = openProject(JSON.parse(JSON.stringify(open(base).document))).props.objects!
  expect(legacy).toEqual([base])

  const c = createCompositor(new T.Scene())
  await c.loadModels(legacy)
  const metadata = c.modelAnimations(base.id)!
  expect(metadata).toEqual(clips)
  metadata[0]!.name = 'Changed outside the player'
  expect(c.modelAnimations(base.id)).toEqual(clips)
  c.sync(legacy, 800)
  const mesh = wing(c.group)
  expect(mesh.position.x).toBe(2)
  expect(mesh.morphTargetInfluences).toEqual([0.25])
  c.dispose()
})

test('absolute sampling keeps instances, keyed parents, visibility and materials independent', async () => {
  const scene = new T.Scene(), c = createCompositor(scene)
  const parent: SceneObject = {
    id: 'group', kind: 'group', position: [0,0,0],
    keys: [
      { at: 0, position: [3,0,0], rotation: [0,0,0], scale: [1,1,1] },
      { at: 1000, position: [7,0,0], rotation: [0,0,0], scale: [1,1,1] },
    ],
  }
  const a: SceneObject = {
    ...base, position: [4,0,0], parent: parent.id, animation: { ...motion },
    materialOverrides: { version: 1, slots: { 'material:0': { roughness: 0.125, color: '#338855' } } },
  }
  const b: SceneObject = {
    ...base, id: 'other', animation: { ...motion, rate: -2, phaseMs: 250 },
  }
  const items = [parent, a, b]
  await c.loadModels(items)
  c.sync(items, 250)
  const first = wing(c.group.children.find(o => o.userData.stageObjectId === parent.id)!)
  const second = wing(c.group.children.find(o => o.userData.stageObjectId === b.id)!)
  const coat = first.material
  expect(first.position.x).toBeCloseTo(1)
  expect(first.getWorldPosition(new T.Vector3()).x).toBeCloseTo(9)
  expect(second.position.x).toBeCloseTo(3)
  expect(coat.color.getHexString()).toBe('338855')
  expect(coat.roughness).toBe(0.125)
  expect(second.material.color.getHexString()).toBe('ffffff')
  b.visible = false
  c.sync(items, 1000)
  expect(first.position.x).toBeCloseTo(0)
  expect(c.group.children.find(o => o.userData.stageObjectId === b.id)?.visible).toBe(false)
  b.visible = true
  c.sync(items, 1875)
  expect(first.position.x).toBeCloseTo(3.5)
  expect(second.position.x).toBeCloseTo(2)
  c.sync(items, 250)
  expect(second.position.x).toBeCloseTo(3)
  expect(first.getWorldPosition(new T.Vector3()).x).toBeCloseTo(9)
  expect(first.material).toBe(coat)
  expect(a.glb).toBe(glb)
  c.dispose()
})

test('clamped clips can rewind after an endpoint, freeze at a phase and restore inactive channels', async () => {
  const c = createCompositor(new T.Scene())
  const item: SceneObject = { ...base, animation: { ...motion, loop: false } }
  const draw = (time: number) => c.sync([item], time)
  await c.loadModels([item])
  draw(5000)
  const mesh = wing(c.group)
  expect(mesh.position.x).toBeCloseTo(4)
  draw(125)
  expect(mesh.position.x).toBeCloseTo(0.5)
  item.animation!.rate = -1
  draw(125)
  expect(mesh.position.x).toBeCloseTo(0)
  item.animation = { ...motion, clip: 1 }
  // 1.6 seconds is not exactly representable as a float32 in a GLB.
  for (const time of [1600, 8000, -8000]) {
    draw(time)
    expect(mesh.morphTargetInfluences![0]).toBeCloseTo(0)
  }
  item.animation = { ...motion, clip: 1, rate: 0, phaseMs: 1200 }
  for (const time of [0, 9000, 400]) {
    draw(time)
    expect(mesh.position.x).toBeCloseTo(2)
    expect(mesh.getVertexPosition(2, new T.Vector3()).y).toBeCloseTo(2.5)
  }
  item.animation.enabled = false
  draw(320)
  expect(mesh.morphTargetInfluences).toEqual([0.25])
  item.animation.enabled = true
  draw(320)
  expect(mesh.morphTargetInfluences![0]).toBeCloseTo(0.75)
  delete item.animation
  draw(320)
  expect(mesh.morphTargetInfluences).toEqual([0.25])
  c.dispose()
})

test('invalid controls cannot enter the editor, replace live instances or partially apply a pose', async () => {
  const c = createCompositor(new T.Scene())
  const item = { ...base, animation: motion }, first = { ...item, id: 'first' }
  await c.loadModels([first, item])
  c.sync([first, item], 250)
  const mesh = wing(c.group)
  for (const time of [NaN, Infinity, -Infinity]) expect(() => c.sync([first, item], time)).toThrow()
  const invalid = [
    null, [], {}, { ...motion, source: 'unexpected' }, { ...motion, enabled: 1 }, { ...motion, loop: 'yes' },
    { ...motion, rate: 8.01 }, { ...motion, rate: NaN }, { ...motion, rate: -9 },
    { ...motion, phaseMs: -86400001 }, { ...motion, phaseMs: Infinity },
    { ...motion, clip: 0.5 }, { ...motion, clip: 'Move' }, { ...motion, clip: -1 },
    { ...motion, clip: 2 }, { ...motion, enabled: false, clip: 2 },
  ]
  const voxel = {
    start: 0, duration: 1000, plan: {
      version: 1, kind: 'stage-voxel-composition', id: 'plan', name: 'Plan', unit: 'block', origin: 'ground-center',
      palette: { stone: { color: '#abcdef', texture: 'stage-pixel-stone' } },
      pieces: [{ id: 'a', material: 'stone', position: [0,0.5,0], size: [1,1,1] }],
    },
  }
  for (const bad of [
    ...invalid.map(animation => ({ ...base, animation })),
    { ...item, kind: 'box' }, { ...item, voxel }, { ...item, glb: fixture(false) },
  ]) {
    expect(() => open(bad)).toThrow()
    const items = [first, bad as SceneObject]
    await expect(c.loadModels(items)).rejects.toThrow()
    expect(() => c.sync(items, 750)).toThrow()
    expect(wing(c.group)).toBe(mesh)
    expect(mesh.position.x).toBeCloseTo(1)
  }
  c.dispose()
})

test('reload and deletion retire the previous animated mesh once and release its clip metadata', async () => {
  const scene = new T.Scene(), c = createCompositor(scene)
  const item = { ...base, animation: motion }
  await c.loadModels([item])
  c.sync([item], 750)
  const previous = wing(scene)
  const disposePrevious = vi.spyOn(previous.geometry, 'dispose')
  await c.loadModels([base])
  c.sync([base], 750)
  const current = wing(scene)
  const disposeCurrent = vi.spyOn(current.geometry, 'dispose')
  expect(current).not.toBe(previous)
  expect(current.position.x).toBe(2)
  expect(disposePrevious).toHaveBeenCalledTimes(1)
  c.sync([], 0)
  expect(c.modelAnimations(item.id)).toBeUndefined()
  expect(disposeCurrent).toHaveBeenCalledTimes(1)
  c.dispose()
  c.dispose()
  expect(disposeCurrent).toHaveBeenCalledTimes(1)
  expect(scene.children).toHaveLength(0)
})

test('STEP keys start on the intended millisecond when seeking both directions', async () => {
  const c = createCompositor(new T.Scene())
  const item = { ...base, glb: fixture(true, 'step'), animation: { ...motion, loop:false } }
  await c.loadModels([item])
  const x = (t:number) => { c.sync([item], t); return wing(c.group).position.x }
  expect([399,400,401,1000,400,399].map(x)).toEqual([0,1,1,4,1,0])
  c.dispose()
})

test('only active scene targets with compatible accessor shapes can play', async () => {
  const c = createCompositor(new T.Scene())
  for (const variant of ['inactive','bad-count','bad-type'] as const) {
    const item = { ...base, glb:fixture(true,variant), animation:motion }
    expect(listModelAnimations(item.glb).some(clip => clip.index === 0)).toBe(false)
    expect(() => open(item)).toThrow()
    await expect(c.loadModels([item])).rejects.toThrow()
  }
  const mixed = { ...base, glb:fixture(true,'mixed'), animation:motion }
  await c.loadModels([mixed])
  c.sync([mixed],250)
  expect(wing(c.group).position.x).toBeCloseTo(1)
  c.dispose()
})

test('held and clamped poses evaluate once until the effective sample or clip changes', async () => {
  const compositor = createCompositor(new T.Scene())
  const update = vi.spyOn(T.AnimationMixer.prototype, 'update')
  const animation = { ...motion, rate: 0, phaseMs: 250 }
  const items = [{ ...base, animation }]
  try {
    await compositor.loadModels(items)
    for (let i = 0; i < 60; i++) compositor.sync(items, i * 16)
    expect(update).toHaveBeenCalledTimes(1)
    expect(wing(compositor.group).position.x).toBe(1)
    Object.assign(animation, { loop: false, rate: 1, phaseMs: 0 })
    for (let i = 0; i < 60; i++) compositor.sync(items, 1000 + i * 16)
    expect(update).toHaveBeenCalledTimes(2)
    expect(wing(compositor.group).position.x).toBe(4)
    compositor.sync(items, 500)
    animation.clip = 1
    compositor.sync(items, 500)
    expect(update).toHaveBeenCalledTimes(4)
    animation.enabled = false
    compositor.sync(items, 500)
    animation.enabled = true
    compositor.sync(items, 500)
    expect(update).toHaveBeenCalledTimes(5)
  } finally {
    update.mockRestore()
    compositor.dispose()
  }
})

test('duplicate GLBs retain shared resources until the last placement retires', async () => {
  const c = createCompositor(new T.Scene())
  const other = { ...base, id: 'other' }
  const items = [base, other, { ...base, id: 'different', glb: fixture(false) }]
  await c.loadModels(items)
  c.sync(items, 0)
  const [first, second, different] = c.group.children.map(wing)
  expect(first).not.toBe(second)
  expect(first!.geometry).toBe(second!.geometry)
  expect(first!.material).toBe(second!.material)
  expect(first!.geometry).not.toBe(different!.geometry)
  const release = vi.spyOn(first!.geometry, 'dispose')
  const releaseBase = vi.spyOn(first!.material, 'dispose')
  other.materialOverrides = { version: 1, slots: { 'material:0': { color: '#ff0000' } } }
  c.sync(items, 0)
  const releaseCopy = vi.spyOn(second!.material, 'dispose')
  expect(first!.material).not.toBe(second!.material)
  c.sync([base], 0)
  expect(releaseCopy).toHaveBeenCalledOnce()
  expect(release).not.toHaveBeenCalled()
  expect(releaseBase).not.toHaveBeenCalled()
  await expect(c.loadModels([base, { ...other, animation: { ...motion, clip: 99 } }])).rejects.toThrow()
  c.sync([base], 0)
  expect(wing(c.group)).toBe(first)
  c.dispose()
  c.dispose()
  expect(release).toHaveBeenCalledOnce()
  expect(releaseBase).toHaveBeenCalledOnce()
})

test('held samples retain skinned bounds and invalidate them on pose change or reset', async () => {
  const gltf = await new GLTFLoader().parseAsync(decodeGLB(glb), '')
  const skin = new T.SkinnedMesh()
  gltf.scene.add(skin)
  const binding = bindModelAnimations(gltf)!
  const held = { ...motion, rate: 0, phaseMs: 250 }
  binding.seek(held, 100)
  const sphere = new T.Sphere()
  const box = new T.Box3()
  skin.boundingSphere = sphere
  skin.boundingBox = box
  binding.seek(held, 500)
  expect(skin.boundingSphere).toBe(sphere)
  expect(skin.boundingBox).toBe(box)
  held.phaseMs = 500
  binding.seek(held, 500)
  expect(skin.boundingSphere).toBeNull()
  expect(skin.boundingBox).toBeNull()
  skin.boundingSphere = sphere
  binding.seek(undefined, 500)
  expect(skin.boundingSphere).toBeNull()
  binding.dispose()
})

test('a superseded load releases pending shared geometry and its base texture once', async () => {
  const compositor = createCompositor(new T.Scene())
  const source = await new GLTFLoader().parseAsync(decodeGLB(glb), '')
  const mesh = wing(source.scene)
  const texture = new T.Texture()
  mesh.material.map = texture
  const releaseTexture = vi.spyOn(texture, 'dispose')
  const releaseGeometry = vi.spyOn(mesh.geometry, 'dispose')
  const loader = vi.spyOn(GLTFLoader.prototype, 'parseAsync')
  loader.mockResolvedValueOnce(source)
  loader.mockImplementationOnce(async () => {
    await compositor.loadModels([])
    return new GLTFLoader().parseAsync(decodeGLB(fixture(false)), '')
  })
  try {
    await expect(compositor.loadModels([
      base, { ...base, id: 'copy' }, { ...base, id: 'third', glb: fixture(false) },
    ])).rejects.toThrow('superseded')
    expect(releaseTexture).toHaveBeenCalledOnce()
    expect(releaseGeometry).toHaveBeenCalledOnce()
    expect(compositor.group.children).toHaveLength(0)
  } finally {
    loader.mockRestore()
    compositor.dispose()
  }
})

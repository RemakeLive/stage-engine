import { expect, test } from 'vitest'
import * as T from 'three'
import {
  parseVoxelPlan,
  validateVoxelBuild,
  createVoxelReveal,
  revealCount,
} from '../src/rig/voxel-composition.ts'
const source = {
  version: 1,
  kind: 'stage-voxel-composition',
  id: 'tiny',
  name: 'Tiny',
  unit: 'block',
  origin: 'ground-center',
  palette: {
    stone: { color: '#abcdef', texture: 'stage-pixel-stone' },
    oak: { color: '#112233', texture: 'stage-pixel-oak' },
  },
  pieces: [
    { id: 'a', material: 'stone', position: [0, 0.5, 0], size: [1, 1, 1] },
    { id: 'b', material: 'oak', position: [0, 1.5, 0], size: [1, 1, 1] },
    { id: 'c', material: 'stone', position: [0, 2.25, 0], size: [1, 0.5, 1] },
  ],
}
test('absolute time builds by material prefix, with unchanged transforms after backward seek', () => {
  const plan = parseVoxelPlan(source),
    model = new T.Group()
  for (const key of Object.keys(plan.palette))
    model.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ name: 'stage-pixel-' + key })))
  const reveal = createVoxelReveal(plan, model),
    counts = () => reveal.object.children.map((o) => (o as T.InstancedMesh).count)
  expect(reveal.seek(0, 100, 300)).toBe(0)
  expect(counts()).toEqual([0, 0])
  reveal.seek(300, 100, 300)
  expect(counts()).toEqual([1, 1])
  reveal.seek(400, 100, 300)
  expect(counts()).toEqual([2, 1])
  const m = new T.Matrix4()
  ;(reveal.object.children[0] as T.InstancedMesh).getMatrixAt(1, m)
  expect(new T.Vector3().setFromMatrixPosition(m).y).toBe(2.25)
  reveal.seek(200, 100, 300)
  expect(counts()).toEqual([1, 0])
  expect(revealCount(3, 0, 100, 300)).toBe(0)
})
test('rejects invalid documents and build timing', () => {
  expect(() => parseVoxelPlan({ ...source, pieces: [...source.pieces].reverse() })).toThrow()
  expect(() => parseVoxelPlan({ ...source, pieces: [source.pieces[0], source.pieces[0]] })).toThrow()
  expect(() => validateVoxelBuild({ plan: source, start: 0, duration: 0 })).toThrow()
  expect(() => validateVoxelBuild({ plan: source, start: 0, duration: 4000 })).not.toThrow()
})

import { vi } from 'vitest'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { createCompositor, type SceneObject } from '../src/rig/compositor.ts'

test('rejects bad materials, dimensions, counts and timing before rendering', async () => {
  const compositor = createCompositor(new T.Scene())
  const plan = parseVoxelPlan(source)
  expect(() => createVoxelReveal(plan, new T.Group())).toThrow('Missing')
  for (const duration of [Infinity, 0, NaN, -1]) expect(() => revealCount(3, 0, 0, duration)).toThrow()
  expect(() => validateVoxelBuild({ plan, start: 3599999, duration: 2 })).toThrow()
  expect(() => parseVoxelPlan({ ...plan, pieces: new Array(100001) })).toThrow()
  expect(() => parseVoxelPlan({ ...plan, pieces: [{ ...plan.pieces[0], position: [0, -1, 0] }] })).toThrow()
  await expect(
    compositor.loadModels([
      { id: 'box', kind: 'box', position: [0, 0, 0], voxel: { plan, start: 0, duration: 4000 } },
    ]),
  ).rejects.toThrow('requires model')
  compositor.dispose()
})

test('reloading a mutated plan retires its instances exactly once and preserves static models', async () => {
  const c = createCompositor(new T.Scene())
  const parse = vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockImplementation(async () => {
    const scene = new T.Group()
    for (const key of ['stone', 'oak'])
      scene.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ name: 'stage-pixel-' + key })))
    return { scene } as GLTF
  })
  try {
    const plan = parseVoxelPlan(structuredClone(source))
    const m: SceneObject = {
      kind: 'model',
      id: 'hut',
      position: [0, 0, 0],
      glb: 'Z2xURgIAAAAYAAAABAAAAEpTT057fSAg',
      voxel: { plan, start: 0, duration: 300 },
    }
    await c.loadModels([m])
    c.sync([m], 300)
    const instance = c.group.children[0]!.children[1]!.children[0] as T.InstancedMesh
    const dispose = vi.spyOn(instance, 'dispose')
    expect(instance.count).toBe(2)
    m.voxel!.duration = 600
    c.sync([m], 300)
    expect(instance.count).toBe(1)
    plan.pieces[0]!.position[0] += 2
    expect(() => c.sync([m], 300)).toThrow('Reload')
    await c.loadModels([m])
    c.sync([m], 300)
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(c.group.children).toHaveLength(1)
    delete m.voxel
    expect(() => c.sync([m], 100)).toThrow('Reload')
    await c.loadModels([m])
    c.sync([m], 100)
    expect(c.group.children[0]!.children).toHaveLength(1)
    expect(c.group.children[0]!.children[0]!.visible).toBe(true)
    const loading = c.loadModels([m])
    c.dispose()
    await expect(loading).rejects.toThrow()
    expect(c.group.children).toHaveLength(0)
  } finally {
    parse.mockRestore()
    c.dispose()
  }
})

import { sameVoxelPlan } from '../src/rig/voxel-composition.ts'
import { authoringProject } from '../src/scene-authoring.ts'
import { readFileSync } from 'node:fs'

test('the checked-in scene includes its component and rejects absent GLB materials', () => {
  const example = JSON.parse(
    readFileSync(new URL('../examples/feria/cottage.stage.json', import.meta.url), 'utf8'),
  )
  expect(authoringProject(example).props.objects?.[0]?.voxel?.plan.pieces).toHaveLength(199)
  const plan = example.scenes[0].layers[0].props.objects[0].voxel.plan
  expect(sameVoxelPlan(plan, structuredClone(plan))).toBe(true)
  const clone = structuredClone(plan)
  clone.palette.stone.color = '#00ff00'
  expect(sameVoxelPlan(plan, clone)).toBe(false)
  plan.palette.unavailable = { color: '#000000', texture: 'stage-pixel-unavailable' }
  plan.pieces[0].material = 'unavailable'
  expect(() => authoringProject(example)).toThrow('Missing voxel material')
})

import { expect, test } from 'vitest'
import { Group, InstancedMesh, Matrix4, Mesh, OctahedronGeometry, Scene, Vector3 } from 'three'
import { createCinematicEnvironment, createSceneryBatch } from '../src/rig/cinematic-environment.ts'

test('the observatory is repeatable, instanced and independent of previous frames', () => {
  const scene = new Scene()
  const create = () => createCinematicEnvironment(scene)
  const env = create()
  const first = scene.getObjectByName('meridian-observatory')!
  const ripples = first.getObjectByName('canal-ripples') as InstancedMesh
  const sample = () => Array.from(ripples.instanceMatrix.array)
  const batches = first.children.filter(node => node instanceof InstancedMesh) as InstancedMesh[]
  expect(batches.length).toBeLessThan(18)
  expect(batches.reduce((sum, batch) => sum + batch.count, 0)).toBeGreaterThan(1200)

  env.draw(3500)
  const initial = sample()
  env.draw(26500)
  expect(sample()).not.toEqual(initial)
  env.draw(3500)
  expect(sample()).toEqual(initial)

  const placement = new Matrix4()
  const center = new Vector3()
  for (const batch of batches.filter(batch => batch.name.startsWith('block'))) {
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, placement)
      center.setFromMatrixPosition(placement)
      if (Math.abs(center.x) < 7 && center.z >= -4 && center.z <= 9) expect(center.y).toBeLessThan(.06)
    }
  }

  const other = create()
  const replica = scene.children.at(-1)!
  other.draw(3500)
  expect(Array.from((replica.getObjectByName('canal-ripples') as InstancedMesh).instanceMatrix.array)).toEqual(initial)
  other.dispose()
  const geometry = (first.children[0] as Mesh).geometry
  let disposals = 0
  geometry.addEventListener('dispose', () => disposals++)
  env.dispose()
  env.dispose()
  expect(disposals).toBe(1)
  expect(scene.children).toEqual([])
  expect(() => env.draw(20)).not.toThrow()
})

test('a custom geometry batches with independent placements and single disposal', () => {
  const group = new Group()
  const gem = new OctahedronGeometry(.5)
  const batch = createSceneryBatch(group, { gem })
  batch.place([1, 2, 3], [2, 2, 1], '#6fdcef', { piece: 'gem', finish: 'glow' })
  batch.place([4, 5, 6], [1, 1, 1], '#ffba79', { piece: 'gem', finish: 'glow' })
  const dispose = batch.build()
  const mesh = group.children[0] as InstancedMesh
  expect(group.children).toHaveLength(1)
  expect(mesh.count).toBe(2)
  expect(mesh.geometry).toBe(gem)
  const matrix = new Matrix4()
  mesh.getMatrixAt(1, matrix)
  expect(new Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([4, 5, 6])
  expect(() => batch.build()).toThrow('already been built')
  let disposals = 0
  gem.addEventListener('dispose', () => disposals++)
  dispose()
  dispose()
  expect(disposals).toBe(1)
  expect(group.children).toEqual([])
})

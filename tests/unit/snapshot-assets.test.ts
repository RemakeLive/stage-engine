import { expect, test } from 'vitest'
import { indexAssets, packSnapshot, restoreAssets } from '../../playground/src/snapshot-assets.ts'
import type { StageDocument } from '../../src/index.ts'

const project = (objects: { glb: string }[]): StageDocument => ({
  version: 1, width: 320, height: 200, components: {},
  scenes: [{ id: 'scene', layers: [{ id: 'layer', component: 'Stage3D', props: { objects } }] }],
})

test('a worker restores only unchanged native model references after cloning', () => {
  const models = ['A', 'B', 'C'].map(value => ({ glb: value.repeat(8192) }))
  const opened = project(models)
  const { slots } = indexAssets(structuredClone(opened))
  const { index } = indexAssets(opened)
  models[0]!.glb = 'D'.repeat(8192)
  const edited = project([models[2]!, models[0]!, { ...models[1]! }, models[1]!])
  const message = structuredClone(packSnapshot(edited, index))
  expect(message.references.size).toBe(2)
  expect(JSON.stringify(message.project)).not.toContain('C'.repeat(8192))
  expect(models[2]!.glb).toHaveLength(8192)
  restoreAssets(message.references, slots)
  expect(JSON.stringify(message.project)).toEqual(JSON.stringify(edited))
  expect(packSnapshot(structuredClone(edited), index).references.size).toBe(0)
})

test('uncached models travel inline and missing worker slots fail closed', () => {
  const glb = 'A'.repeat(1024 * 1024)
  const input = project(Array.from({ length: 35 }, () => ({ glb })))
  const { index, slots } = indexAssets(input)
  expect(slots.length).toBe(32)
  const { references } = packSnapshot(input, index)
  expect(references.size).toBe(32)
  expect(() => restoreAssets(references, [])).toThrow('Missing native model')
})

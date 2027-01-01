import { expect, test } from 'vitest'
import { applyPropsPatch, propsPatch } from '../../src/player/props-patch.ts'
import { validateLayerProps } from '../../src/core/validate.ts'

test('immutable props patches match fresh snapshots in both directions without unchanged assets', () => {
  const shared = { id: 'a', glb: 'X'.repeat(100000), name: 'A' }
  const base = { objects: [shared], shots: [{ at: 0 }], removed: true }
  const edit = { ...base, objects: [{ ...shared, name: 'B', position: [2, 1, 4] }] }
  const imported = { objects: [...edit.objects, { id: 'b', glb: 'Y'.repeat(10000) }], shots: [] }
  for (const [from, to] of [[base, edit], [edit, imported], [imported, edit], [edit, base]] as const) {
    const patch = propsPatch(from, to)
    expect(JSON.stringify(patch)).not.toContain(shared.glb)
    expect(applyPropsPatch(structuredClone(from), structuredClone(patch))).toEqual(to)
  }
  expect(applyPropsPatch(base, propsPatch(base, edit)).shots).toBe(base.shots)
  expect(base.objects[0]!.name).toBe('A')
})

test('a patch treats untrusted JSON keys as data and does not traverse inherited values', () => {
  const next = JSON.parse('{"__proto__":{"example":2},"constructor":0,"a.b":true}')
  const result = applyPropsPatch({}, propsPatch({}, next))
  expect(Object.hasOwn(result, '__proto__')).toBe(true)
  expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
  expect(result).toEqual(next)
  expect(() => applyPropsPatch({}, { fields: [['constructor', { fields: [] }]] })).toThrow('Stale')
})

test('props-only validation rejects invalid data without inspecting unrelated document layers', () => {
  expect(() => validateLayerProps({ props: { object: [NaN] } }, 'layer')).toThrow()
  expect(() => validateLayerProps({ props: { x: { $from: '' } } }, 'layer')).toThrow()
  expect(() => validateLayerProps({ props: { object: { id: 1 } } }, 'layer')).not.toThrow()
})

test('removing the first model preserves the surviving GLBs in both directions', () => {
  const models = ['A','B','C'].map(id => ({ id, glb:id.repeat(100000) }))
  const before = { objects: models }
  const after = { objects: structuredClone(models.slice(1)) }
  const moved = { objects: [{ ...models[2]!, name: "Edited" }, models[1]!] }
  for (const [from, to] of [[before, after], [after, before], [after, moved], [moved, after]] as const) {
    const patch = propsPatch(from, to)
    expect(JSON.stringify(patch)).not.toMatch(/[BC]{100}/)
    expect(applyPropsPatch(from, patch)).toEqual(to)
  }
})

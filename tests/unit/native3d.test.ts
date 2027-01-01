import { expect, test } from 'vitest'
import { camera, descendants, editable, initialModel, marks, pose, setShot, toggleKey, transform, validateModel, type Transform } from '../../playground/src/native3d/model.ts'

const moved: Transform = { position: [4, 5, 6], rotation: [0, 90, 0], scale: [2, 3, 4] }
const initial = initialModel()
const box = initial.objects[0]!

test('the native layer is ordinary, independently serializable stage data', () => {
  const roundtrip = JSON.parse(JSON.stringify(initial))
  expect(validateModel(roundtrip, 5000)).toEqual(initial)
  expect(initial.objects).toEqual([box])
  expect(descendants({ ...initial, objects: [
    { id: 'group', kind: 'group', position: [0, 0, 0] },
    { ...box, parent: 'group' },
  ] }, 'group')).toEqual(new Set(['box', 'group']))
  expect(marks(initial, '@world')).toEqual([])
  expect(editable(initial, 'missing', 100, true)).toBe(false)
  const edited = transform(initial, box.id, 1000, moved, false)
  expect(pose(edited.objects[0]!, 0)).toEqual(moved)
  expect(marks(edited, box.id)).toEqual([])
  expect(initial).toEqual(initialModel())
})

test('one auto-key gesture anchors the original pose and never overwrites another key', () => {
  const animated = transform(initial, box.id, 1200, moved, true)
  expect(marks(animated, box.id).map(k => k.at)).toEqual([0, 1200])
  const item = animated.objects[0]!
  expect(pose(item, 0)).toEqual(pose(box, 0))
  expect(pose(item, 600).rotation[1]).toBe(45)
  expect(editable(animated, box.id, 600, false)).toBe(false)
  expect(() => transform(animated, box.id, 600, moved, false)).toThrow()
  const inserted = toggleKey(animated, box.id, 600)
  expect(marks(inserted, box.id).map(k => k.at)).toEqual([0, 600, 1200])
  const updated = transform(inserted, box.id, 600, moved, false)
  expect(pose(updated.objects[0]!, 600)).toEqual(moved)
  expect(toggleKey(updated, box.id, 600)).toEqual(animated)
  expect(initial).toEqual(initialModel())
})

test('held and smooth transforms keep their outgoing interpolation on edits', () => {
  const animated = transform(initial, box.id, 1000, moved, true)
  const item = animated.objects[0]!
  item.keys![0]!.interpolation = 'smooth'
  expect(pose(item, 250).rotation[1]).toBe(14.0625)
  item.keys![0]!.interpolation = 'hold'
  expect(pose(item, 999)).toEqual(pose(box, 0))
  const updated = transform(animated, box.id, 0, moved, true)
  expect(updated.objects[0]!.keys![0]!.interpolation).toBe('hold')
  expect(toggleKey(animated, box.id, 500).objects[0]!.keys![1]!.interpolation).toBe('hold')
})

test('camera edits sample the layer clock, including hard cuts and the last camera key', () => {
  const shot = { ...camera(initial, 2000), fov: 66 }
  const still = setShot(initial, shot, false)
  expect(still.shots).toEqual([{ ...shot, at: 0 }])
  const moving = setShot(initial, shot, true)
  expect(camera(moving, 500).fov).toBe(39)
  const cut = setShot(moving, { ...shot, cut: true }, false)
  expect(camera(cut, 1999).fov).toBe(34)
  expect(camera(cut, 2000).fov).toBe(66)
  expect(toggleKey(cut, '', 2000)).toEqual(initial)
  expect(() => toggleKey(initial, '', 0)).toThrow()
  expect(() => validateModel(moving, 1500)).toThrow()
  expect(validateModel(moving, 2000)).toEqual(moving)
})

test('host data rejects unsupported capabilities and malformed scene graphs', () => {
  const shot = initial.shots[0]!
  for (const patch of [
    { actors: [{}] }, { environment: 'village' }, { shaderPack: {} }, { background: { $from: 'input' } },
    { lighting: { fill: 1, injected: true } }, { shots: [] }, { shots: [shot, shot] }, { shots: [{ ...shot, to: shot.from }] },
    { objects: [{ ...box, parent: 'missing' }] }, { objects: [...initial.objects, box] },
    { objects: [{ ...box, parent: 'box' }] }, { objects: [{ ...box, kind: 'group', parent: 'box' }] },
    { objects: Array.from({ length: 81 }, (_, i) => ({ kind: 'light', id: 'light' + i, position: [0, 0, 0] })) },
    ...[
      { id: '@world' }, { kind: 'model', glb: 'url' }, { glb: 'url' }, { scale: [0, 1, 1] }, { position: [0, NaN, 2] },
      { material: { url: 'remote' } }, { keys: [{ ...moved, at: 0, interpolation: 'unknown' }] },
      { keys: [{ ...moved, at: 50 }, { ...moved, at: 10 }] }, { keys: [{ ...moved, at: 0, code: '' }] },
    ].map(change => ({ objects: [{ ...box, parent: undefined, ...change }] })),
  ]) expect(() => validateModel({ ...initial, ...patch }, 1000)).toThrow()
})

import { Object3D, Scene } from 'three'
import { expect, test } from 'vitest'
import { createCompositor, type SceneObject } from '../src/rig/compositor.ts'
import { revealAmount, revealPose, validReveal, type Reveal } from '../src/rig/reveal.ts'
import { gizmoFrame } from '../src/native-transform.ts'
import { validateNativeProps } from '../src/native-validation.ts'

const reveal: Reveal = { enter: 100, exit: 500, duration: 200, easing: 'smooth', direction: 'up', distance: 4 }
const objects: SceneObject[] = [
  { id: 'zone', kind: 'group', position: [0, 3, 0], reveal },
  { id: 'rock', kind: 'box', position: [0, 2, 0], parent: 'zone' },
]

test('absolute seeks, reverse, wrap and a second visit without another object', () => {
  const cycle = { ...reveal, repeatMs: 1000 }
  expect([0, 100, 200, 300, 500, 600, 700, 1200, 200, 0].map(t => revealAmount(cycle, t)))
    .toEqual([0, 0, .5, 1, 1, .5, 0, .5, .5, 0])
  expect(revealAmount(reveal, 150)).toBe(.15625)
  expect(revealAmount({ ...reveal, easing: 'linear' }, 150)).toBe(.25)
  const wrap = { ...cycle, enter: 500, exit: 100 }
  expect([0, 200, 300, 500, 600, 1000].map(t => revealAmount(wrap, t))).toEqual([1, .5, 0, 0, .5, 1])
})

test('rendered group and nested gizmo use the same pose without baking it into keys', () => {
  const copy = structuredClone(objects)
  const scene = new Scene(), renderer = createCompositor(scene)
  try {
    for (const t of [0, 200, 310, 710, 200]) {
      renderer.sync(objects, t)
      scene.updateMatrixWorld(true)
      const zone = renderer.group.children[0]!
      const child = gizmoFrame(objects, 1, t)
      expect(!!child).toBe(zone.visible)
      if (!child) continue
      expect(child.position.toArray()).toEqual(zone.children[0]!.matrixWorld.elements.slice(12, 15))
      const frame = gizmoFrame(objects, 0, t)!
      const proxy = new Object3D()
      proxy.position.copy(frame.position)
      proxy.position.x++
      expect(frame.read(proxy, 'translate')!.position).toEqual([1, 3, 0])
      expect(revealPose(frame.sample, { ...reveal, direction: 'left' }, 200)?.position[0]).toBe(2)
    }
    expect(objects).toEqual(copy)
  } finally { renderer.dispose() }
})

test('only bounded, data-only transitions on groups enter Studio', () => {
  const props = { actors: [], objects, lighting: {}, background: '#000000', shots: [{ at: 0, from: [1,2,3], to: [0,0,0], fov: 50 }] }
  expect(() => validateNativeProps(props, 1000)).not.toThrow()
  for (const patch of [{ duration: 0 }, { repeatMs: 200 }, { distance: Infinity }, { direction: 'other' }, { script: 'x' }]) {
    expect(validReveal({ ...reveal, ...patch })).toBe(false)
  }
  expect(() => validateNativeProps({ ...props, objects: [objects[0], { ...objects[1], reveal }] }, 1000)).toThrow()
})

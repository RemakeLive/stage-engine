import { expect, test } from 'vitest'
import { Euler, MathUtils, Object3D, Quaternion, Scene, Vector3 } from 'three'
import { createCompositor, type SceneObject } from '../src/rig/compositor.ts'
import { changedTransform, gizmoFrame } from '../src/native-transform.ts'
import type { Vec3 } from '../src/rig/pose.ts'

const group: SceneObject = {
  id: 'group', kind: 'group', position: [0, 0, 0],
  keys: [
    { at: 0, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    { at: 2000, position: [2, 4, 0], rotation: [0, 180, 0], scale: [1, 1, 3] },
  ],
}
const box: SceneObject = {
  id: 'box', kind: 'box', parent: 'group',
  position: [1, 2, 3], rotation: [360, 0, -720], scale: [3, 4, 5],
}

function rotation(degrees: Vec3) {
  return new Quaternion().setFromEuler(new Euler(...degrees.map(MathUtils.degToRad) as Vec3))
}

test('world translation maps through the sampled parent without altering keyed data or other channels', () => {
  const initial = structuredClone([group, box])
  const frame = gizmoFrame([group, box], 1, 1000)!
  expect(frame.position.distanceTo(new Vector3(7, 4, -1))).toBeLessThan(1e-10)
  const proxy = new Object3D()
  proxy.position.copy(frame.position)
  expect(changedTransform(frame.sample, frame.read(proxy, 'translate')!)).toBe(false)
  proxy.position.x += 4
  const next = frame.read(proxy, 'translate')!
  expect(new Vector3(...next.position).distanceTo(new Vector3(1, 2, 5))).toBeLessThan(1e-10)
  expect(next.rotation).toEqual(box.rotation)
  expect(next.scale).toEqual(box.scale)
  expect([group, box]).toEqual(initial)
})

test('nested nonuniform groups match the compositor under world and local translations', () => {
  const scene = new Scene()
  const compositor = createCompositor(scene)
  const inner: SceneObject = {
    id: 'inner', parent: group.id, kind: 'group',
    position: [-3, 2, 1], scale: [.25, 2, 1.5], rotation: [55, 18, 27],
  }
  const items = [group, inner, { ...box, parent: inner.id, rotation: [12, 15, 55] as Vec3 }]
  const frame = gizmoFrame(items, 2, 750)!
  compositor.sync(items, 750)
  const node = compositor.group.children[0]!.children[0]!.children[0]!
  expect(node.getWorldPosition(new Vector3()).distanceTo(frame.position)).toBeLessThan(1e-10)
  for (const axis of [new Vector3(0, 1, 0), new Vector3(1, 0, 0).applyQuaternion(frame.quaternion)]) {
    const proxy = new Object3D()
    proxy.position.copy(frame.position).add(axis)
    compositor.sync([group, inner, { ...items[2]!, ...frame.read(proxy, 'translate')! }], 750)
    expect(node.getWorldPosition(new Vector3()).distanceTo(proxy.position)).toBeLessThan(1e-10)
  }
  compositor.dispose()
})

test('world and local rotations stay distinct and continuous across authored turns', () => {
  const frame = gizmoFrame([group, box], 1, 1000)!
  const proxy = new Object3D()
  proxy.quaternion.copy(frame.quaternion).premultiply(rotation([0, 0, 15]))
  const world = frame.read(proxy, 'rotate')!
  expect(world.rotation[0]).toBeCloseTo(345)
  expect(world.rotation[2]).toBeCloseTo(-720)
  proxy.quaternion.copy(frame.quaternion).multiply(rotation([0, 0, 15]))
  const local = frame.read(proxy, 'rotate')!
  expect(local.rotation[0]).toBeCloseTo(360)
  expect(local.rotation[2]).toBeCloseTo(-705)
  expect(local.position).toEqual(box.position)
  expect(local.scale).toEqual(box.scale)
})

test('rotation past the XYZ singularities preserves the previous Euler branch', () => {
  for (const sign of [1, -1]) {
    const frame = gizmoFrame([{ ...box, parent: undefined, rotation: [31, sign * 89, 15] }], 0, 0)!
    const proxy = new Object3D()
    let previous = frame.sample
    for (const angle of [90, 91, 120, 179, 181, 251, 270, 271]) {
      proxy.quaternion.copy(rotation([31, sign * angle, 15]))
      previous = frame.read(proxy, 'rotate', previous)!
      expect(previous.rotation[0]).toBeCloseTo(31)
      expect(previous.rotation[1]).toBeCloseTo(sign * angle)
      expect(previous.rotation[2]).toBeCloseTo(15)
    }
  }
})

test('scale stays local and positive, hidden or singular hierarchies cannot start gestures', () => {
  const frame = gizmoFrame([group, box], 1, 1000)!
  const proxy = new Object3D()
  proxy.scale.set(-2, .5, 1200)
  expect(frame.read(proxy, 'scale')).toEqual({ ...frame.sample, scale: [.001, .5, 1000] })
  proxy.scale.set(NaN, 1, 1)
  expect(frame.read(proxy, 'scale')).toBeUndefined()
  expect(gizmoFrame([{ ...group, visible: false }, box], 1, 1000)).toBeUndefined()
  expect(gizmoFrame([{ ...group, keys: [], scale: [1, 0, 1] }, box], 1, 1000)).toBeUndefined()
  expect(gizmoFrame([{ ...group, parent: 'group' }, box], 1, 1000)).toBeUndefined()
})

test('a stationary rotation at or near a pole never creates an edit', () => {
  for (const sign of [-1, 1]) {
    for (const angles of [[0, 90 * sign, 70], [33, 89.99 * sign, 35]] as Vec3[]) {
      const frame = gizmoFrame([group, { ...box, rotation: angles }], 1, 1000)!
      const proxy = new Object3D()
      proxy.quaternion.copy(frame.quaternion)
      expect(changedTransform(frame.sample, frame.read(proxy, 'rotate')!)).toBe(false)
    }
  }
})

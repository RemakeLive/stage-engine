import { Scene } from 'three'
import { createCompositor } from '../src/rig/compositor.ts'
import { describe, expect, it } from 'vitest'
import { createPhysicsWorld, dampingScale, PHYSICS_DT, validateObjectPhysics } from '../src/rig/physics.ts'
import { fromCatalog } from '../src/project.ts'
import type { SceneObject } from '../src/rig/compositor.ts'

describe('deterministic physics', () => {
  it('validates body options', () => {
    expect(() => validateObjectPhysics({ body: 'dynamic', mass: 2 })).not.toThrow()
    expect(() => validateObjectPhysics({ body: 'ethereal' })).toThrow()
    expect(() => validateObjectPhysics({ body: 'dynamic', mass: 0 })).toThrow()
  })

  it('falls under gravity and matches after seek-back', () => {
    const items: SceneObject[] = [
      { id: 'crate', kind: 'box', position: [0, 4, 0], scale: [1, 1, 1], physics: { body: 'dynamic', mass: 1 } },
    ]
    const world = createPhysicsWorld()
    const mid = world.sample(items, 500).get('crate')!
    const later = world.sample(items, 1200).get('crate')!
    expect(mid.position[1]).toBeLessThan(4)
    expect(later.position[1]).toBeLessThan(mid.position[1]!)
    const again = world.sample(items, 500).get('crate')!
    expect(again.position).toEqual(mid.position)
    expect(again.rotation).toEqual(mid.rotation)
  })

  it('lets storm wind lift dynamic debris', () => {
    const items: SceneObject[] = [
      { id: 'plank', kind: 'box', position: [2, 0.5, 0], scale: [0.8, 0.2, 0.4], physics: { body: 'dynamic', mass: 0.4 } },
    ]
    const calm = createPhysicsWorld()
    const gale = createPhysicsWorld({ intensity: 1.6, position: [0, 0, 0], radius: 18, seed: 5 })
    const a = calm.sample(items, 1500).get('plank')!
    const b = gale.sample(items, 1500).get('plank')!
    expect(b.position[1]).toBeGreaterThan(a.position[1]!)
    expect(Math.hypot(b.position[0]! - 2, b.position[2]!)).toBeGreaterThan(0.05)
  })

  it('collides dynamic bodies and keeps a fixed timestep', () => {
    expect(PHYSICS_DT).toBeCloseTo(1 / 120, 10)
    const items: SceneObject[] = [
      { id: 'a', kind: 'box', position: [-0.4, 1, 0], physics: { body: 'dynamic', mass: 1, restitution: 0.1 } },
      { id: 'b', kind: 'box', position: [0.4, 1, 0], physics: { body: 'dynamic', mass: 1, restitution: 0.1 } },
      { id: 'floor', kind: 'box', position: [0, -0.5, 0], scale: [8, 1, 8], physics: { body: 'static' } },
    ]
    const world = createPhysicsWorld()
    const pose = world.sample(items, 800)
    expect(pose.get('a')!.position[0]).toBeLessThan(-0.05)
    expect(pose.get('b')!.position[0]).toBeGreaterThan(0.05)
  })

  it('round-trips physics through project JSON', () => {
    const project = fromCatalog({
      version: 1, name: 'Debris', width: 640, height: 360, background: '#cfd8e3', duration: 3000,
      props: {
        actors: [],
        shots: [{ at: 0, from: [5, 3, 7], to: [0, 1, 0] }],
        storm: { intensity: 1, seed: 1 },
        objects: [
          { id: 'box', kind: 'box', position: [1, 2, 0], color: '#8b5a2b', physics: { body: 'dynamic', mass: 0.8, friction: 0.3 } },
        ],
      },
    }, 3000, 'Debris')
    expect(project.props.objects![0]!.physics).toEqual({ body: 'dynamic', mass: 0.8, friction: 0.3 })
  })
})

it('holds the absolute simulation limit across repeated, incremental and reverse seeks', () => {
  const items: SceneObject[] = [{ id: 'crate', kind: 'box', position: [2, 4, 3], physics: { body: 'dynamic' } }]
  const world = createPhysicsWorld({ intensity: 1 })
  const pose = world.sample(items, 180000)
  expect(world.sample(items, 180000)).toEqual(pose)
  world.sample(items, 50000)
  expect(world.sample(items, 180000)).toEqual(pose)
  expect(world.sample(items, 120000)).toEqual(pose)
})

it('collides with keyed static geometry at its current position and extent', () => {
  const items: SceneObject[] = [
    { id: 'crate', kind: 'box', position: [1, 5, 0], physics: { body: 'dynamic', restitution: 0, linearDamping: 0 } },
    { id: 'platform', kind: 'box', position: [8, 2, 0], physics: { body: 'static' },
      keys: [8, 0].map((x, i) => ({ at: i * 250, position: [x, 2, 0], scale: [1 + i * 3, 1, 1], rotation: [0, 0, 0] })) },
  ]
  const crate = createPhysicsWorld().sample(items, 1000).get('crate')!
  // Platform top is Y=2.5. A fallen crate would rest near Y=0.5.
  expect(crate.position[1]).toBeGreaterThan(2.5)
  expect(crate.position[1]).toBeLessThan(4)
})

it('takes a newly dynamic primitive out of a live batch', () => {
  const items: SceneObject[] = Array.from({ length: 512 }, (_, i) => ({ id: String(i), kind: 'box', position: [i, 4, 0] }))
  const renderer = createCompositor(new Scene())
  try {
    renderer.sync(items, 0)
    items[0]!.physics = { body: 'dynamic' }
    const poses = createPhysicsWorld().sample(items, 500)
    renderer.sync(items, 500, poses)
    const box = renderer.group.children.find(o => o.userData.stageObjectId === '0')
    expect(box?.position.y).toBe(poses.get('0')!.position[1])
  } finally { renderer.dispose() }
})

it('rejects group-local physics instead of colliding in the wrong space', () => {
  const items: SceneObject[] = [
    { id: 'mount', kind: 'group', position: [10, 0, 0] },
    { id: 'crate', parent: 'mount', kind: 'box', position: [0, 1, 0], physics: { body: 'dynamic' } },
  ]
  expect(() => createPhysicsWorld().sample(items, 100)).toThrow(/root/)
  const renderer = createCompositor(new Scene())
  try { expect(() => renderer.sync(items, 0)).toThrow(/root/) } finally { renderer.dispose() }
})

it('projects the local XY plane into world bounds for walls and floors', () => {
  const height = (angle: number) => createPhysicsWorld().sample([
    { id: 'wall', kind: 'plane', position: [0, 3, 0], rotation: [angle, 0, 0], scale: [4, 4, 1], physics: { body: 'static' } },
    { id: 'crate', kind: 'box', position: [0, 6, 0], physics: { body: 'dynamic', linearDamping: 0, restitution: 0 } },
  ], 1300).get('crate')!.position[1]
  const flat = createPhysicsWorld().sample([
    { id: 'wall', kind: 'plane', position: [0, 3, 0], rotation: [0, 0, 0], scale: [4, 4, 1], physics: { body: 'static' } },
    { id: 'crate', kind: 'box', position: [0, 6, 0], physics: { body: 'dynamic', linearDamping: 0, restitution: 0 } },
  ], 1300).get('crate')!
  const upright = createPhysicsWorld().sample([
    { id: 'wall', kind: 'plane', position: [0, 3, 0], rotation: [-90, 0, 0], scale: [4, 4, 1], physics: { body: 'static' } },
    { id: 'crate', kind: 'box', position: [0, 6, 0], physics: { body: 'dynamic', linearDamping: 0, restitution: 0 } },
  ], 1300).get('crate')!
  expect(flat.position[1]).toBeGreaterThan(5)
  expect(upright.position[1]).toBeGreaterThan(3)
  expect(upright.position[1]).toBeLessThan(flat.position[1]!)
  expect(height(0)).toBeGreaterThan(5)
  expect(height(-90)).toBeGreaterThan(3)
})

it('rests a rotated nonuniform box on its world AABB height', () => {
  const y = createPhysicsWorld().sample([
    { id: 'plank', kind: 'box', position: [0, 6, 0], rotation: [0, 0, 90], scale: [4, 1, 1],
      physics: { body: 'dynamic', restitution: 0, linearDamping: 0 } },
  ], 1600).get('plank')!.position[1]
  expect(y).toBeCloseTo(2)
})

it('applies damping as a 1/s rate independent of the step size', () => {
  expect(validateObjectPhysics.bind(null, { body: 'dynamic', linearDamping: 5 })).not.toThrow()
  expect(() => validateObjectPhysics({ body: 'dynamic', linearDamping: 21 })).toThrow()
  const perSecond = Math.exp(-1)
  const from120 = dampingScale(1, 1 / 120) ** 120
  const from60 = dampingScale(1, 1 / 60) ** 60
  const from30 = dampingScale(1, 1 / 30) ** 30
  expect(from120).toBeCloseTo(perSecond, 10)
  expect(from60).toBeCloseTo(perSecond, 10)
  expect(from30).toBeCloseTo(perSecond, 10)
  expect(dampingScale(0.5, PHYSICS_DT)).toBeCloseTo(Math.exp(-0.5 * PHYSICS_DT), 12)
  // Default damping must leave enough energy for storm lift (the old per-step 0.08 left ~0).
  const items: SceneObject[] = [
    { id: 'plank', kind: 'box', position: [1.5, 0.4, 0], scale: [0.7, 0.15, 0.35], physics: { body: 'dynamic', mass: 0.35 } },
  ]
  const calm = createPhysicsWorld().sample(items, 1800).get('plank')!
  const gale = createPhysicsWorld({ intensity: 1.5, position: [0, 0, 0], radius: 16, seed: 3 }).sample(items, 1800).get('plank')!
  expect(gale.position[1]).toBeGreaterThan(calm.position[1]! + 0.2)
})

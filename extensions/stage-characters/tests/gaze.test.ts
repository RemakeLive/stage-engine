import { createPhysicsWorld } from '../src/rig/physics.ts'
import { describe, expect, it } from 'vitest'
import { applyGaze, sampleGaze, validateGaze } from '../src/rig/gaze.ts'
import { toFrame, toAngles } from '../src/rig/pose.ts'
import { openProject } from '../src/project.ts'
import adapter from '../src/Characters.vue?raw'
import { presets } from '../src/rig/presets.ts'

describe('character gaze and reactions', () => {
  it('validates gaze targets and strength', () => {
    expect(() => validateGaze({ target: { point: [0, 5, -4] }, strength: 0.8 })).not.toThrow()
    expect(() => validateGaze({ target: { object: 'storm-core' } })).not.toThrow()
    expect(() => validateGaze({ target: { point: [0, 1, 0], object: 'x' } })).toThrow()
    expect(() => validateGaze({ strength: 2 })).toThrow()
  })

  it('turns the head toward a world point deterministically', () => {
    const frame = toFrame({})
    const place = { x: 0, y: 0, z: 0, yaw: 0 }
    const a = applyGaze(frame, place, 5, [4, 6, 8], 1)
    const b = applyGaze(frame, place, 5, [4, 6, 8], 1)
    expect(toAngles(a.rotations.head, 'head')).toEqual(toAngles(b.rotations.head, 'head'))
    const left = applyGaze(frame, place, 5, [-6, 4, 4], 1)
    expect(toAngles(left.rotations.head, 'head')[1]).toBeLessThan(toAngles(a.rotations.head, 'head')[1]!)
    expect(applyGaze(frame, place, 5, [4, 6, 8], 0)).toEqual(frame)
  })

  it('samples object targets from scene transforms', () => {
    const actors = [{
      id: 'hero',
      height: 5,
      path: [{ at: 0, x: -2, z: 4, yaw: 20 }],
      gaze: { target: { object: 'marker' }, strength: 1 },
    }]
    const objects = [{ id: 'marker', kind: 'sphere' as const, position: [3, 4, -1] as [number, number, number] }]
    const gaze = sampleGaze(actors[0]!, 0, actors, objects)
    expect(gaze.target).toEqual([3, 4, -1])
    expect(gaze.strength).toBe(1)
  })

  it('ships amaze and cower presets and accepts them in cues', () => {
    expect(presets.amaze.label).toMatch(/Asombro|amaze/i)
    expect(presets.cower.duration).toBeGreaterThan(0)
    const pose = presets.amaze.pose(0.5)
    expect(pose.joints?.armR?.[0]).toBeGreaterThan(1)
    const project = openProject({
      version: 1, name: 'Awe', width: 640, height: 360, background: '#cfe0ea',
      components: { Characters: { source: adapter } },
      scenes: [{
        id: 'main', start: 'load', loop: true, duration: 4000,
        layers: [{
          id: 'characters', component: 'Characters',
          props: {
            actors: [{
              id: 'viewer',
              look: { kind: 'minecraft' },
              cues: [{ at: 0, play: 'amaze' }, { at: 2000, play: 'cower', fade: 300 }],
              gaze: { target: { point: [0, 8, -6] }, strength: 1 },
            }],
            shots: [{ at: 0, from: [4, 3, 8], to: [0, 2, 0] }],
            objects: [{ id: 'box', kind: 'box', position: [0, 0.5, 0] }],
          },
        }],
      }],
    })
    expect(project.props.actors[0]!.cues.map(c => c.play)).toEqual(['amaze', 'cower'])
    expect(project.props.actors[0]!.gaze?.target?.point).toEqual([0, 8, -6])
  })
})

it('looks straight ahead along the actor’s rotated positive Z axis', () => {
  for (const yaw of [-45, 45, 90]) {
    const a = yaw * Math.PI / 180
    const frame = toFrame({})
    const result = applyGaze(frame, { x: 0, y: 0, z: 0, yaw }, 5, [Math.sin(a), 4.25, Math.cos(a)], 1)
    expect(toAngles(result.rotations.head, 'head')[1]).toBeCloseTo(toAngles(frame.rotations.head, 'head')[1])
  }
})

it('looks at the world pose of a parented object', () => {
  const actor = { id: 'hero', gaze: { target: { object: 'marker' } } }
  const objects = [
    { id: 'mount', kind: 'group' as const, position: [10, 2, -1] as [number, number, number] },
    { id: 'marker', parent: 'mount', kind: 'sphere' as const, position: [1, 0, 0] as [number, number, number] },
  ]
  expect(sampleGaze(actor, 0, [actor], objects).target).toEqual([11, 2, -1])
})

it('tracks the simulated pose of a falling body', () => {
  const actor = { id: 'hero', gaze: { target: { object: 'crate' } } }
  const objects = [{ id: 'crate', kind: 'box' as const, position: [0, 4, 0] as [number, number, number], physics: { body: 'dynamic' as const } }]
  const poses = createPhysicsWorld().sample(objects, 500)
  const target = sampleGaze(actor, 500, [actor], objects, poses).target!
  expect(target).toEqual(poses.get('crate')!.position)
  expect(target[1]).toBeLessThan(4)
})

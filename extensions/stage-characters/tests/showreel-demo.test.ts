import { describe, expect, it } from 'vitest'
import { openProject } from '../src/project.ts'
import adapter from '../src/Characters.vue?raw'
import { showreelDemo } from '../src/showreel-demo.ts'
import { createPhysicsWorld } from '../src/rig/physics.ts'
import { sampleStorm } from '../src/rig/storm.ts'
import { sampleGaze } from '../src/rig/gaze.ts'
import { validateNativeProps } from '../src/native-validation.ts'

describe('showreel demo', () => {
  it('validates the combined storm, gaze, life and physics project', () => {
    const props = showreelDemo()
    const project = openProject({
      version: 1, name: 'Storm watch', width: 1280, height: 720, background: props.background,
      components: { Characters: { source: adapter } },
      scenes: [{
        id: 'main', start: 'load', loop: true, duration: 10000,
        layers: [{ id: 'characters', component: 'Characters', props }],
      }],
    })
    expect(project.props.storm?.keys?.length).toBeGreaterThanOrEqual(3)
    expect(project.props.actors.map(a => a.gaze?.target?.point?.[1])).toEqual([11, 10])
    expect(project.props.actors.flatMap(a => a.cues.map(c => c.play))).toContain('amaze')
    expect(project.props.objects!.filter(o => o.physics?.body === 'dynamic').length).toBeGreaterThanOrEqual(3)

    const mid = sampleStorm(project.props.storm, 2200)
    expect(mid.intensity).toBeGreaterThan(1)
    const gaze = sampleGaze(project.props.actors[0]!, 2000, project.props.actors, project.props.objects ?? [])
    expect(gaze.target?.[1]).toBeGreaterThan(8)
    const physics = createPhysicsWorld(project.props.storm)
    const before = physics.sample(project.props.objects ?? [], 0).get('plank')!
    const after = physics.sample(project.props.objects ?? [], 2500).get('plank')!
    expect(after.position).not.toEqual(before.position)
    expect(physics.sample(project.props.objects ?? [], 2500).get('plank')!.position).toEqual(after.position)
    expect(validateNativeProps(props, 10000)).toBe(props)
  })
})

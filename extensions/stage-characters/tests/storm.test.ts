import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createStorm, sampleStorm, sampleStormWind, validateStorm } from '../src/rig/storm.ts'
import { fromCatalog } from '../src/project.ts'

describe('storm', () => {
  it('samples intensity keys and lightning flashes deterministically', () => {
    const storm = {
      intensity: 0.2,
      position: [0, 0, 0] as [number, number, number],
      radius: 20,
      seed: 7,
      keys: [
        { at: 0, intensity: 0.1 },
        { at: 2000, intensity: 1.5 },
        { at: 4000, intensity: 0.4 },
      ],
    }
    validateStorm(storm, 5000)
    expect(sampleStorm(storm, 0).intensity).toBeCloseTo(0.1, 5)
    expect(sampleStorm(storm, 2000).intensity).toBeCloseTo(1.5, 5)
    expect(sampleStorm(storm, 1000).intensity).toBeGreaterThan(0.1)
    expect(sampleStorm(storm, 1000).intensity).toBeLessThan(1.5)
    const a = sampleStorm(storm, 3400)
    const b = sampleStorm(storm, 9000)
    expect(sampleStorm(storm, 3400)).toEqual(a)
    expect(a.flash).toBeGreaterThanOrEqual(0)
    expect(b.seed).toBe(7)
    expect(() => validateStorm({ intensity: 3 })).toThrow()
  })

  it('exposes a swirling wind field that weakens with distance', () => {
    const sample = sampleStorm({ intensity: 1.2, position: [0, 0, 0], radius: 12, seed: 1 }, 1000)
    const near = sampleStormWind(sample, [2, 1, 0])
    const far = sampleStormWind(sample, [40, 1, 0])
    expect(Math.hypot(...near.force)).toBeGreaterThan(Math.hypot(...far.force))
    expect(sampleStormWind(sampleStorm(undefined, 1000), [0, 1, 0]).force).toEqual([0, 0, 0])
  })

  it('rebuilds the same GPU state after seeking backwards', () => {
    const scene = new THREE.Scene()
    const effects = createStorm(scene)
    const root = scene.getObjectByName('Stage storm')!
    const snap = () => ({
      funnel: root.children.find(c => c instanceof THREE.Mesh && (c.material as THREE.MeshStandardMaterial).opacity !== undefined)!.rotation.y,
      light: root.children.find(c => c instanceof THREE.PointLight)!.intensity,
    })
    effects.draw(sampleStorm({ intensity: 1, seed: 3 }, 7100))
    const expected = snap()
    effects.draw(sampleStorm({ intensity: 1, seed: 3 }, 18000))
    expect(snap()).not.toEqual(expected)
    effects.draw(sampleStorm({ intensity: 1, seed: 3 }, 7100))
    expect(snap().funnel).toBeCloseTo(expected.funnel, 8)
    expect(snap().light).toBeCloseTo(expected.light, 8)
    effects.dispose()
    expect(scene.getObjectByName('Stage storm')).toBeUndefined()
  })

  it('accepts storm props in catalog projects', () => {
    const project = fromCatalog({
      version: 1, name: 'Gale', width: 640, height: 360, background: '#101820', duration: 5000,
      props: {
        actors: [],
        shots: [{ at: 0, from: [8, 4, 10], to: [0, 1, 0] }],
        objects: [{ id: 'ground', kind: 'box', position: [0, -0.5, 0], scale: [20, 1, 20] }],
        storm: { intensity: 1, position: [0, 0, -2], radius: 16, seed: 2 },
      },
    }, 5000, 'Gale')
    expect(project.props.storm?.intensity).toBe(1)
  })
})

it('holds all channels until the first storm key', () => {
  const first = { at: 5000, position: [1, 2, 3] as [number, number, number], radius: 7, intensity: 0 }
  const keys = [first, { at: 6000, position: [4, 5, 6] as [number, number, number], radius: 10, intensity: 1 }]
  expect(sampleStorm({ keys }, 0)).toMatchObject({ position: first.position, radius: 7, intensity: 0 })
})

it('keeps omitted channels across keys and moves the whole effect vertically', () => {
  const position: [number, number, number] = [1, 4, -2]
  const storm = { intensity: .2, keys: [
    { at: 0, intensity: 1, position }, { at: 1000, radius: 20 }, { at: 2000, intensity: .5 },
  ] }
  const scene = new THREE.Scene()
  const weather = createStorm(scene)
  try {
    weather.draw(sampleStorm(storm, 0))
    expect(scene.getObjectByName('Stage storm')!.position.toArray()).toEqual(position)
    expect(sampleStorm(storm, 1000)).toMatchObject({ intensity: 1, position, radius: 20 })
    expect(sampleStorm(storm, 2000)).toMatchObject({ intensity: .5, position, radius: 20 })
  } finally { weather.dispose() }
})

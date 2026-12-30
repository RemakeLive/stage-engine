import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { cinematicLighting, createCinematicEffects, sampleCinematicEffects } from '../src/rig/cinematic-effects.ts'

describe('cinematic effects', () => {
  it('stages a visible blackout and restoration at stable timestamps', () => {
    expect(sampleCinematicEffects(2000).energy).toBeGreaterThan(.8)
    expect(sampleCinematicEffects(11000).instability).toBeGreaterThan(.8)
    expect(sampleCinematicEffects(19000)).toMatchObject({ storm: 1, instability: 0 })
    expect(sampleCinematicEffects(19000).energy).toBeLessThan(.04)
    expect(sampleCinematicEffects(27300).surge).toBeGreaterThan(.9)
    expect(sampleCinematicEffects(34000)).toMatchObject({ energy: 1, storm: 0, surge: 0 })
    expect(sampleCinematicEffects(NaN)).toEqual(sampleCinematicEffects(0))
  })

  it('controls weather and portal strength independently without losing absolute time', () => {
    const t = 13200
    const normal = sampleCinematicEffects(t)
    expect(sampleCinematicEffects(t, { weather: 0 })).toMatchObject({ storm: 0, energy: normal.energy, instability: normal.instability, flash: 0 })
    expect(sampleCinematicEffects(t, { portalStrength: 0 })).toMatchObject({ storm: normal.storm, energy: 0, instability: 0, flash: normal.flash })
    expect(sampleCinematicEffects(t, { weather: 99, portalStrength: -2 })).toMatchObject({ storm: normal.storm * 2, energy: 0 })
    expect(sampleCinematicEffects(t, { weather: Infinity })).toEqual(normal)
  })

  it('reconstructs lighting, particles and shards after backward seeking', () => {
    const scene = new THREE.Scene()
    const key = new THREE.DirectionalLight('#fff4df', 2)
    const fill = new THREE.HemisphereLight('#dedfff', '#916833', 3)
    scene.add(key, fill)
    const oldFog = new THREE.Fog('white', 200, 300)
    scene.fog = oldFog
    const effects = createCinematicEffects(scene)
    const root = scene.getObjectByName('Cinematic weather & portal')!
    const points = root.children.find(item => item instanceof THREE.Points)!
    const shards = root.children.find(item => item instanceof THREE.InstancedMesh)!
    const snapshot = () => ({
      key: key.intensity, color: key.color.getHex(), ground: fill.groundColor.getHex(), fog: scene.fog?.color.getHex(),
      positions: Array.from(points.geometry.attributes.position!.array),
      opacity: Array.from(points.geometry.attributes.aAlpha!.array),
      instances: Array.from(shards.instanceMatrix.array),
    })
    effects.draw(9400)
    const expected = snapshot()
    effects.draw(18000)
    expect(snapshot()).not.toEqual(expected)
    effects.draw(9400)
    expect(snapshot()).toEqual(expected)
    effects.dispose()
    effects.dispose()
    expect(scene.children).toEqual([key, fill])
    expect(scene.fog).toBe(oldFog)
    expect(key.intensity).toBe(2)
    expect(key.color.getHexString()).toBe('fff4df')
    expect(fill.intensity).toBe(3)
    expect(fill.groundColor.getHexString()).toBe('916833')
  })

  it('stages the repair prop in hand reach before lifting it into the portal', () => {
    const scene = new THREE.Scene()
    const effects = createCinematicEffects(scene)
    const core = scene.getObjectByName('Repair circuit core')!
    effects.draw(14000)
    expect(core.visible).toBe(false)
    effects.draw(23000)
    expect(core.visible).toBe(true)
    expect(core.position.x).toBe(-.65)
    expect(core.position.z).toBe(-4.25)
    effects.draw(25900)
    expect(core.position.y).toBeGreaterThan(3)
    effects.draw(27000)
    expect(core.visible).toBe(false)
    effects.dispose()
  })

  it('supports a host-provided data-only lighting track and portal position', () => {
    const scene = new THREE.Scene()
    const preset = cinematicLighting[0]!
    const effects = createCinematicEffects(scene, {
      portal: { center: [4, 5, -7], radius: 1 },
      lighting: [{ ...preset, at: 0, keyPower: 1 }, { ...preset, at: 1000, keyPower: 3 }],
    })
    effects.draw(500)
    const root = scene.getObjectByName('Cinematic weather & portal')!
    const lights = root.children.filter(item => item instanceof THREE.DirectionalLight)
    expect(lights[0]!.intensity).toBe(2)
    const portal = root.children.find(item => item instanceof THREE.Mesh && item.geometry instanceof THREE.PlaneGeometry) as THREE.Mesh<THREE.PlaneGeometry>
    expect(portal.position.toArray()).toEqual([4, 5, -7])
    expect(portal.geometry.parameters.width).toBe(2)
    effects.dispose()
  })
})

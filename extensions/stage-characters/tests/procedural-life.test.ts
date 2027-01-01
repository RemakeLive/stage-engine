import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  bindProceduralLife,
  lifeTimeMs,
  validateProceduralLife,
  type ProceduralLife,
} from '../src/rig/procedural-life.ts'
import { fromCatalog } from '../src/project.ts'
import { encodeGLB } from '../src/rig/compositor.ts'

function birdGlb(namedWings = true) {
  const values: number[] = [], bufferViews: object[] = [], accessors: object[] = []
  function floats(data: number[]) {
    const bufferView = bufferViews.length
    bufferViews.push({ buffer: 0, byteOffset: 4 * values.length, byteLength: 4 * data.length, target: 34962 })
    values.push(...data)
    accessors.push({ bufferView, componentType: 5126, count: data.length / 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] })
    return accessors.length - 1
  }
  const position = floats([0, 0, 0, 1, 0, 0, 0, 1, 0])
  const nodes = namedWings
    ? [{ name: 'Body', mesh: 0 }, { name: 'Wing_L', mesh: 0, translation: [-0.4, 0.2, 0] }, { name: 'Wing_R', mesh: 0, translation: [0.4, 0.2, 0] }]
    : [{ name: 'Bird', mesh: 0 }]
  const bin = new Float32Array(values)
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes: [{ primitives: [{ attributes: { POSITION: position }, material: 0 }] }],
    materials: [{ name: 'feather' }], buffers: [{ byteLength: bin.byteLength }], accessors, bufferViews,
  }))
  const size = Math.ceil(json.length / 4) * 4
  const bytes = new Uint8Array(28 + size + bin.byteLength)
  const header = new DataView(bytes.buffer)
  ;[0x46546c67, 2, bytes.length, size, 0x4e4f534a].forEach((v, i) => header.setUint32(4 * i, v, true))
  bytes.fill(32, 20, 20 + size)
  bytes.set(json, 20)
  header.setUint32(20 + size, bin.byteLength, true)
  header.setUint32(24 + size, 0x004e4942, true)
  bytes.set(new Uint8Array(bin.buffer), 28 + size)
  return encodeGLB(bytes.buffer)
}

describe('procedural life', () => {
  it('validates the portable contract', () => {
    expect(() => validateProceduralLife({ mode: 'flap' })).not.toThrow()
    expect(() => validateProceduralLife({ mode: 'glide' })).toThrow()
    expect(() => validateProceduralLife({ mode: 'walk', rate: 9 })).toThrow()
    expect(() => validateProceduralLife({ mode: 'hop', amplitude: -1 })).toThrow()
  })

  it('is absolute-time and deterministic for winged and single-mesh birds', () => {
    const root = new THREE.Group()
    const left = new THREE.Object3D(); left.name = 'Wing_L'; root.add(left)
    const right = new THREE.Object3D(); right.name = 'Wing_R'; root.add(right)
    const life = bindProceduralLife(root)
    const cfg: ProceduralLife = { mode: 'flap', rate: 1, amplitude: 1, phaseMs: 0 }
    life.seek(cfg, 250)
    const a = left.quaternion.toArray()
    life.seek(cfg, 900)
    expect(left.quaternion.toArray()).not.toEqual(a)
    life.seek(cfg, 250)
    expect(left.quaternion.toArray()).toEqual(a)
    expect(right.quaternion.z).toBeCloseTo(-left.quaternion.z, 5)

    const mono = new THREE.Group()
    const mesh = new THREE.Object3D(); mesh.name = 'Bird'; mono.add(mesh)
    const single = bindProceduralLife(mono)
    single.seek({ mode: 'flap' }, 250)
    const y0 = mono.position.y
    single.seek({ mode: 'flap' }, 400)
    single.seek({ mode: 'flap' }, 250)
    expect(mono.position.y).toBeCloseTo(y0, 8)
    expect(lifeTimeMs({ mode: 'swim', rate: 2, phaseMs: 100 }, 50)).toBe(200)
  })

  it('round-trips through project JSON', () => {
    const glb = birdGlb()
    const life: ProceduralLife = { mode: 'flap', enabled: true, rate: 1.25, amplitude: 0.8, phaseMs: 40 }
    const project = fromCatalog({
      version: 1, name: 'Birds', width: 640, height: 360, background: '#ffffff', duration: 4000,
      props: {
        actors: [],
        shots: [{ at: 0, from: [0, 2, 6], to: [0, 1, 0] }],
        objects: [{ id: 'bird', kind: 'model', position: [0, 2, 0], glb, life }],
      },
    }, 4000, 'Birds')
    expect(project.props.objects![0]!.life).toEqual(life)
    expect(() => fromCatalog({
      version: 1, name: 'Bad', width: 640, height: 360, duration: 1000,
      props: {
        actors: [], shots: [{ at: 0, from: [0, 1, 2], to: [0, 0, 0] }],
        objects: [{ id: 'box', kind: 'box', position: [0, 0.5, 0], life: { mode: 'flap' } }],
      },
    }, 1000, 'Bad')).toThrow()
  })
})

it('layers flapping over a sampled clip without resetting the legs or accumulating offsets', () => {
  const root = new THREE.Group(), leg = new THREE.Group(), wing = new THREE.Group()
  wing.name = 'Wing_L'
  leg.name = 'Leg_L'
  root.add(wing, leg)
  const binding = bindProceduralLife(root)
  leg.position.y = 3
  wing.rotation.x = .4
  const clip = wing.quaternion.clone()
  binding.seek({ mode: 'flap' }, 110)
  expect(leg.position.y).toBe(3)
  const first = wing.quaternion.clone()
  expect(first.equals(clip)).toBe(false)
  binding.seek({ mode: 'flap' }, 110)
  expect(wing.quaternion.equals(first)).toBe(true)
  binding.seek(undefined, 110)
  expect(wing.quaternion.equals(clip)).toBe(true)
})

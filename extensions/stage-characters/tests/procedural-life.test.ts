import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  bindProceduralLife,
  classify,
  flapStroke,
  jointPivot,
  lifeTimeMs,
  sideOf,
  wingStanceFromBox,
  validateProceduralLife,
  type ProceduralLife,
} from '../src/rig/procedural-life.ts'
import { fromCatalog } from '../src/project.ts'
import { createCompositor, encodeGLB } from '../src/rig/compositor.ts'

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

/** Folded wing hanging below a shoulder-ish origin, matching CC0 birds. */
function foldedWing(name: string, x: number) {
  const wing = new THREE.Group()
  wing.name = name
  wing.position.set(x, 0.2, 0)
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.24))
  mesh.name = `${name} • Wildlife`
  mesh.position.set(x > 0 ? 0.02 : -0.02, -0.06, -0.04)
  wing.add(mesh)
  return wing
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
    const left = new THREE.Object3D(); left.name = 'Wing_L'; left.position.x = 0.4; root.add(left)
    const right = new THREE.Object3D(); right.name = 'Wing_R'; right.position.x = -0.4; root.add(right)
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
  wing.position.x = 0.3
  leg.name = 'Leg_L'
  leg.position.x = 0.1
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

it('does not double-drive a child mesh when its parent limb is already classified', () => {
  const root = new THREE.Group()
  const wing = new THREE.Group(); wing.name = 'Wing_R'; wing.position.x = -0.2
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.3))
  mesh.name = 'Wing_R • Wildlife'
  wing.add(mesh)
  const leg = new THREE.Group(); leg.name = 'Leg_L'; leg.position.x = 0.1
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.08))
  foot.name = 'Foot_L'
  leg.add(foot)
  root.add(wing, leg)
  const parts = classify(root)
  expect(parts.map(p => p.node.name).sort()).toEqual(['Leg_L', 'Wing_R'])
  const binding = bindProceduralLife(root)
  const meshRest = mesh.quaternion.clone()
  const footRest = foot.quaternion.clone()
  binding.seek({ mode: 'flap' }, 200)
  expect(mesh.quaternion.equals(meshRest)).toBe(true)
  expect(foot.quaternion.equals(footRest)).toBe(true)
  expect(wing.quaternion.equals(meshRest)).toBe(false)
})

it('detects camelCase WingL/WingR and falls back to local X when the name is ambiguous', () => {
  expect(sideOf('WingL', 0.1)).toBe(-1)
  expect(sideOf('WingR', -0.1)).toBe(1)
  expect(sideOf('animal-voxel-chicken WingL', 0)).toBe(-1)
  expect(sideOf('LeftWing', 0)).toBe(-1)
  expect(sideOf('Wing_R', 0)).toBe(1)
  expect(sideOf('Tail', 0)).toBe(0)
  expect(sideOf('Tail', 0.2)).toBe(-1)
  expect(sideOf('Tail', -0.2)).toBe(1)
  expect(sideOf('Wing', 0.3)).toBe(-1)
  expect(sideOf('Wing', -0.3)).toBe(1)

  const root = new THREE.Group()
  const left = foldedWing('WingL', 0.1)
  const right = foldedWing('WingR', -0.1)
  root.add(left, right)
  const binding = bindProceduralLife(root)
  const parts = binding.parts()
  expect(parts.map(p => ({ name: p.name, side: p.side, role: p.role, stance: p.stance }))).toEqual([
    { name: 'WingL', side: -1, role: 'wing', stance: 'folded' },
    { name: 'WingR', side: 1, role: 'wing', stance: 'folded' },
  ])
  // Shoulder = body-facing edge (min X on left / max X on right), not the outer tip.
  expect(parts[0]!.pivot[0]).toBeLessThan(0)
  expect(parts[1]!.pivot[0]).toBeGreaterThan(0)
  binding.seek({ mode: 'flap' }, 180)
  // Mirrored flap: opposite Z signs, same magnitude.
  expect(Math.sign(left.quaternion.z || 1)).not.toBe(Math.sign(right.quaternion.z || 1))
  expect(Math.abs(left.quaternion.z)).toBeCloseTo(Math.abs(right.quaternion.z), 5)
})

it('pivots at the shoulder and oscillates around an open pose for folded and spread wings', () => {
  // Folded birds: always open (positive), beat around ~0.72 with glide holds — never through the torso.
  expect(flapStroke(0, 1, 'folded')).toBeCloseTo(0.72, 5)
  const foldedAngles = Array.from({ length: 40 }, (_, i) => flapStroke(i / 40, 1, 'folded'))
  expect(Math.min(...foldedAngles)).toBeGreaterThan(0.2)
  expect(Math.max(...foldedAngles)).toBeLessThan(1.25)
  expect(Math.min(...foldedAngles)).toBeLessThan(0.72)
  expect(Math.max(...foldedAngles)).toBeGreaterThan(0.72)

  // Spread insects: signed stroke around rest so the wing rises and falls through the authored pose.
  const spreadAngles = Array.from({ length: 40 }, (_, i) => flapStroke(i / 40, 1, 'spread'))
  expect(Math.min(...spreadAngles)).toBeLessThan(-0.25)
  expect(Math.max(...spreadAngles)).toBeGreaterThan(0.25)
  expect(spreadAngles.some(a => a < 0) && spreadAngles.some(a => a > 0)).toBe(true)

  const left = foldedWing('WingL', 0.1)
  const tipX = jointPivot(left, -1, 'wing').x
  const box = new THREE.Box3().setFromObject(left.children[0]!)
  // Local tip is the outer (+X) edge; shoulder must be the inner edge.
  left.updateWorldMatrix(true, true)
  const inv = left.matrixWorld.clone().invert()
  const local = box.clone().applyMatrix4(inv)
  expect(tipX).toBeCloseTo(local.min.x, 5)
  expect(tipX).toBeLessThan(local.max.x - 0.01)
  expect(wingStanceFromBox(local)).toBe('folded')

  const spread = new THREE.Group(); spread.name = 'Wing_L'; spread.position.x = 0.05
  const flat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.18))
  flat.position.set(0.12, 0.01, 0)
  spread.add(flat)
  expect(wingStanceFromBox(new THREE.Box3().setFromObject(flat))).toBe('spread')

  const root = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.28))
  body.name = 'Body'
  const leftWing = foldedWing('WingL', 0.09)
  const rightWing = foldedWing('WingR', -0.09)
  root.add(body, leftWing, rightWing)
  const binding = bindProceduralLife(root)
  const tip = new THREE.Vector3()
  for (let t = 0; t <= 2000; t += 50) {
    binding.seek({ mode: 'flap', amplitude: 1 }, t)
    root.updateWorldMatrix(true, true)
    tip.set(0.04, -0.12, -0.1).applyMatrix4(leftWing.children[0]!.matrixWorld)
    expect(tip.x).toBeGreaterThan(0.02)
    tip.set(-0.04, -0.12, -0.1).applyMatrix4(rightWing.children[0]!.matrixWorld)
    expect(tip.x).toBeLessThan(-0.02)
  }
})

it('keeps hop/walk leg pivots at the authored origin so hips do not slide', () => {
  const root = new THREE.Group()
  const leg = new THREE.Group(); leg.name = 'Leg_L'; leg.position.set(0.08, 0, 0)
  const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06))
  thigh.position.set(0.01, -0.1, 0.02)
  leg.add(thigh)
  root.add(leg)
  const parts = classify(root)
  expect(parts).toHaveLength(1)
  expect(parts[0]!.role).toBe('leg')
  expect(parts[0]!.pivot.toArray()).toEqual([0, 0, 0])

  const binding = bindProceduralLife(root)
  const restY = leg.position.y
  const restX = leg.position.x
  binding.seek({ mode: 'hop', amplitude: 1 }, 120)
  // Body lifts; leg rotates about origin without an extra mesh-edge translation.
  expect(leg.position.x).toBeCloseTo(restX, 8)
  expect(Math.abs(leg.position.y - restY)).toBeLessThan(1e-8)
})

function skinnedWingGlb() {
  const chunks: ArrayBuffer[] = []
  const views: object[] = [], accessors: object[] = []
  let offset = 0
  function push(data: ArrayBufferView, extra: object) {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const pad = (4 - (offset % 4)) % 4
    offset += pad
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength })
    chunks.push(bytes.slice().buffer)
    offset += bytes.byteLength
    accessors.push({ bufferView: views.length - 1, ...extra })
    return accessors.length - 1
  }
  const position = push(new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 0.3, 0]), {
    componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [0.2, 0.3, 0],
  })
  const joints = push(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), {
    componentType: 5121, count: 3, type: 'VEC4',
  })
  const weights = push(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), {
    componentType: 5126, count: 3, type: 'VEC4',
  })
  const ibm = push(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), {
    componentType: 5126, count: 1, type: 'MAT4',
  })
  const bin = new Uint8Array(offset)
  let cursor = 0
  for (const [i, chunk] of chunks.entries()) {
    const view = views[i] as { byteOffset: number; byteLength: number }
    cursor = view.byteOffset
    bin.set(new Uint8Array(chunk), cursor)
  }
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: 'Wing_L', translation: [0.2, 0.1, 0] },
      { name: 'Body', mesh: 0, skin: 0 },
    ],
    skins: [{ joints: [0], inverseBindMatrices: ibm }],
    meshes: [{ primitives: [{ attributes: { POSITION: position, JOINTS_0: joints, WEIGHTS_0: weights } }] }],
    buffers: [{ byteLength: bin.byteLength }], accessors, bufferViews: views,
  }))
  const size = Math.ceil(json.length / 4) * 4
  const bytes = new Uint8Array(28 + size + bin.byteLength)
  const header = new DataView(bytes.buffer)
  ;[0x46546c67, 2, bytes.length, size, 0x4e4f534a].forEach((v, i) => header.setUint32(4 * i, v, true))
  bytes.fill(32, 20, 20 + size)
  bytes.set(json, 20)
  header.setUint32(20 + size, bin.byteLength, true)
  header.setUint32(24 + size, 0x004e4942, true)
  bytes.set(bin, 28 + size)
  return encodeGLB(bytes.buffer)
}

it('invalidates skinned bounds after procedural life moves bones without a clip', async () => {
  const glb = skinnedWingGlb()
  const item = { id: 'bird', kind: 'model' as const, position: [0, 0, 0] as [number, number, number], glb, life: { mode: 'flap' as const } }
  const renderer = createCompositor(new THREE.Scene())
  try {
    await renderer.loadModels([item])
    renderer.sync([item], 0)
    const skin = renderer.group.getObjectByProperty('type', 'SkinnedMesh') as THREE.SkinnedMesh
    expect(skin).toBeTruthy()
    skin.computeBoundingSphere()
    expect(skin.boundingSphere).not.toBeNull()
    renderer.sync([item], 240)
    expect(skin.boundingSphere).toBeNull()
    skin.computeBoundingSphere()
    renderer.sync([{ ...item, life: undefined }], 240)
    expect(skin.boundingSphere).toBeNull()
  } finally { renderer.dispose() }
})

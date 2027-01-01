import { expect, test, vi } from 'vitest'
import * as T from 'three'
import { sampleAtmosphere } from '../src/rig/atmosphere.ts'
import { encodeGLB } from '../src/rig/compositor.ts'
import { createShow, type createWorld } from '../src/rig/scene.ts'
import { outdoorDefaults, outdoorSlots, sampleOutdoors, type Outdoors } from '../src/rig/outdoors.ts'
import { createOutdoorPass } from '../src/rig/outdoor-pass.ts'
import { fromCatalog, openProject } from '../src/project.ts'

// Only material references matter here. The browser test uses actual GLB geometry.
const json = JSON.stringify({
  asset: { version: '2.0' },
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ material: 0 }, { material: 1 }] }],
  materials: [{}, { extensions: { KHR_materials_unlit: {} } }, {}],
})
const bytes = new Uint8Array(20 + Math.ceil(json.length / 4) * 4).fill(32)
const header = new DataView(bytes.buffer)
for (const [i, n] of [0x46546c67, 2, bytes.length, bytes.length - 20, 0x4e4f534a].entries())
  header.setUint32(4 * i, n, true)
bytes.set(new TextEncoder().encode(json), 20)
const glb = encodeGLB(bytes.buffer)
const config: Outdoors = {
  ...outdoorDefaults(),
  water: {
    object: 'lake',
    material: 'material:0',
    level: -0.5,
    ripples: 0.5,
    reflectivity: 0.7,
    reflection: 'planar',
  },
  dome: { object: 'lake', material: 'material:1' },
}
function catalog(outdoors: unknown, atmosphereKeys?: unknown[]) {
  return fromCatalog(
    {
      version: 1,
      width: 640,
      height: 360,
      name: 'Lake',
      duration: 20000,
      background: '#ffffff',
      props: {
        actors: [],
        objects: [{ id: 'lake', kind: 'model', position: [0, 0, 0], glb }],
        shots: [{ at: 0, from: [0, 3, 7], to: [0, 0, 0] }],
        atmosphere: { outdoors },
        ...(atmosphereKeys ? { atmosphereKeys } : {}),
      },
    },
    20000,
    'Lake',
  )
}
test('portable environment is local, bounded and retained in editable JSON only at the base', () => {
  expect(outdoorSlots(glb).map((m) => [m.id, m.unlit])).toEqual([
    ['material:0', false],
    ['material:1', true],
  ])
  const scene = catalog(config, [
    { at: 0, sunPower: 1 },
    { at: 2000, sunPower: 2 },
  ])
  expect(openProject(JSON.parse(JSON.stringify(scene.document))).props.atmosphere?.outdoors).toEqual(config)
  for (const at of [0, 1000, 2000])
    expect(sampleAtmosphere(scene.props.atmosphere!, scene.props.atmosphereKeys!, at)).not.toHaveProperty(
      'outdoors',
    )
  expect(() => catalog(config, [{ at: 0, outdoors: config }])).toThrow()
  for (const value of [
    null,
    [],
    { version: 2 },
    { source: 'invalid' },
    { cycleMs: 1000.1 },
    { cycleMs: 999 },
    { cycleMs: 3600001 },
    { rain: 1.1 },
    { clouds: -0.1 },
    { travel: 181 },
    { azimuth: 361 },
    { elevation: -5 },
    { wind: NaN },
    { dome: config.water },
    { dome: { object: 'lake', material: 'material:0' } },
    { dome: { ...config.dome, url: 'invalid' } },
    { water: null },
  ]) {
    expect(() => catalog(value === null || Array.isArray(value) ? value : { ...config, ...value })).toThrow()
  }
  for (const patch of [
    { object: 'absent' },
    { material: 'material:1' },
    { material: 'material:2' },
    { ripples: Infinity },
    { reflectivity: -1 },
    { level: 501 },
    { reflection: 'custom' },
    { fragment: 'invalid' },
  ]) {
    expect(() => catalog({ ...config, dome: undefined, water: { ...config.water, ...patch } })).toThrow()
  }
})

test('sun and weather are sampled on a closed clock with -Z north', () => {
  const noon = { ...config, azimuth: 0, elevation: 30 }
  const a = sampleOutdoors(noon, 0)
  expect(a.sun[1]).toBeCloseTo(0.5)
  expect(a.sun[2]).toBeCloseTo(-Math.sqrt(0.75))
  expect(sampleOutdoors(noon, 5000).sun[0]).toBeGreaterThan(0)
  expect(sampleOutdoors(noon, 20000)).toEqual(a)
  expect(sampleOutdoors({ ...noon, rain: 1 }, 0).daylight).toBeLessThan(a.daylight)
})

test('bad outdoor settings release an injected editor world', async () => {
  const dispose = vi.fn()
  await expect(
    createShow(
      {} as HTMLCanvasElement,
      { actors: [], shots: [], atmosphere: { outdoors: { ...config, cycleMs: 0 } } },
      { dispose } as unknown as ReturnType<typeof createWorld>,
    ),
  ).rejects.toThrow()
  expect(dispose).toHaveBeenCalledOnce()
})

test('surface isolation, inverse-transpose plane normals and restoration on failure', () => {
  const parent = new T.Group(),
    root = new T.Group()
  const lake = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial()),
    dome = new T.Mesh(),
    boat = new T.Mesh()
  const original = lake.material
  parent.scale.set(1, 2, 1)
  parent.rotation.x = Math.PI / 4
  root.rotation.x = -Math.atan(0.5)
  parent.add(root)
  root.add(dome)
  dome.add(lake)
  lake.add(boat)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    sun = new T.DirectionalLight(),
    fill = new T.HemisphereLight()
  scene.add(parent)
  camera.position.set(0, 6, 8)
  camera.lookAt(0, 0, 0)
  const render = vi.fn(() => {
    expect(lake.layers.mask).toBe(0)
    expect(dome.layers.mask).toBe(0)
    const seen: T.Object3D[] = []
    scene.traverseVisible((o) => {
      if (camera.layers.test(o.layers)) seen.push(o)
    })
    expect(seen).toContain(boat)
  })
  const renderer = {
    render,
    clippingPlanes: [],
    shadowMap: { enabled: true },
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
  }
  const world = { scene, camera, sun, renderer } as unknown as ReturnType<typeof createWorld>
  const pass = createOutdoorPass(world, config, ({ material }) => ({
    root,
    meshes: [material === 'material:0' ? lake : dome],
  }))
  const draw = () =>
    pass.draw(1200, sampleAtmosphere({}, [], 0), fill, () => {
      expect(lake.layers.mask).toBe(1)
      expect(lake.material).not.toBe(original)
      expect(dome.layers.mask).toBe(0)
    })
  draw()
  expect(render).toHaveBeenCalledOnce()
  expect(lake.material).toBe(original)
  expect(dome.layers.mask).toBe(1)
  // The root and boat are still in front of the camera. Only the bound
  // primitive is outside the frustum, and its matrices have not been flushed.
  lake.position.x = 1000
  boat.position.x = -1000
  draw()
  expect(render).toHaveBeenCalledOnce()
  lake.position.x = boat.position.x = 0
  root.rotation.x = -Math.atan(2)
  draw()
  expect(render).toHaveBeenCalledOnce()
  root.rotation.x = -Math.atan(0.5)
  render.mockImplementationOnce(() => {
    throw Error('interrupted')
  })
  expect(draw).toThrow('interrupted')
  expect(renderer.shadowMap.enabled).toBe(true)
  expect(renderer.clippingPlanes).toEqual([])
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null)
  expect(lake.material).toBe(original)
  expect(lake.layers.mask).toBe(1)
  expect(dome.layers.mask).toBe(1)
  pass.dispose()
  expect(scene.children).toEqual([parent])
})

import { afterEach, expect, test, vi } from 'vitest'
import { validateNativeProps } from '../src/native-validation.ts'
import { clearAssetCache, encodeNativeGLB } from '../src/native-assets.ts'
import { liveScene, refreshScene } from '../src/native-scene.ts'
import { resolveGrade } from '../src/rig/grade.ts'
import { defaultTerrain } from '../src/rig/terrain.ts'
import { outdoorDefaults } from '../src/rig/outdoors.ts'
import { authoringProject } from '../src/scene-authoring.ts'
import type { Actor, SceneObject } from '../src/rig/scene.ts'

const shot = { at: 0, from: [0, 2, 7], to: [0, 0, 0], fov: 35 }
const actor: Actor = {
  id: 'guide', height: 2, look: { kind: 'minecraft', slim: true },
  path: [{ at: 0, x: 1, yaw: 30 }], cues: [{ at: 0, play: 'idle' }, { at: 1250.5, play: 'greet' }],
  clips: { greet: { duration: 1000, keys: [{ at: 0, pose: { joints: { armR: [0, 2, 0] } } }] } },
}
const scene = { shots: [shot], actors: [actor], objects: [] as SceneObject[], lighting: { fill: .6 }, background: '#c7d5e5' }

afterEach(() => {
  vi.restoreAllMocks()
  clearAssetCache()
})

function glb(patch: Record<string, unknown> = {}, bin?: Uint8Array) {
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scenes: [{ nodes: [] }], ...(bin && { buffers: [{ byteLength: bin.length }] }), ...patch,
  }))
  const length = Math.ceil(json.length / 4) * 4
  const data = new Uint8Array(20 + length + (bin ? 8 + bin.length : 0))
  const view = new DataView(data.buffer)
  for (const [i, value] of [0x46546c67, 2, data.length, length, 0x4e4f534a].entries()) view.setUint32(i * 4, value, true)
  data.fill(32, 20)
  data.set(json, 20)
  if (bin) {
    view.setUint32(20 + length, bin.length, true)
    view.setUint32(24 + length, 0x004e4942, true)
    data.set(bin, 28 + length)
  }
  return data.buffer
}

test('native validation is read-only, including unsorted tracks, while legacy import still sorts', () => {
  const props = { ...scene, shots: [{ ...shot, at: 1250.5 }, shot] }
  expect(() => validateNativeProps(props, 2000)).toThrow()
  expect(props.shots.map(k => k.at)).toEqual([1250.5, 0])
  const project = authoringProject({
    version: 1, width: 640, height: 360, components: { Characters: { source: '' } },
    scenes: [{ duration: 2000, layers: [{ component: 'Characters', props }] }],
  })
  expect(project.props.shots.map(k => k.at)).toEqual([0, 1250.5])
  const snapshot = structuredClone(props)
  expect(validateNativeProps(props, 2000)).toBe(props)
  expect(props).toEqual(snapshot)
  expect(() => validateNativeProps(props, 1250)).toThrow()
})

test('host accepts fixed grades, atmospheric keys and bounded clip data only', () => {
  const grade = resolveGrade({ name: 'Test', preset: 'diffusion' })
  const props = {
    ...scene, atmosphere: { sky: '#334455' }, atmosphereKeys: [{ at: 1100, floor: false }],
    captions: [{ at: 500, text: 'Caption' }], terrain: defaultTerrain, shaderPack: grade,
    objects: [{ id: 'dust', kind: 'particles', position: [1, 0, 0],
      particle: { count: 10, speed: 1, spread: 2, size: 3 } }],
  }
  expect(validateNativeProps(props, 2000)).toBe(props)
  for (const patch of [
    { shaderPack: { ...grade, fragment: grade.fragment + '\n' } },
    { shots: [{ ...shot, script: 'extra' }] },
    { source: 'extra' }, { terrain: { ...defaultTerrain, url: 'remote' } },
    { objects: [{ ...props.objects[0], id: actor.id }] },
    { objects: [{ ...props.objects[0], glb: 'remote' }] },
    { actors: [{ ...actor, look: { ...actor.look, skin: 'https://invalid.example/skin.png' } }] },
    { actors: [{ ...actor, look: { kind: 'roblox', rig: 'R6', shirt: 'blob:test' } }] },
    { actors: [{ ...actor, clips: { greet: { duration: 1, keys: [{ at: 0, pose: { pins: { unknown: [0, 0, 0] } } }] } } }] },
    { actors: [{ ...actor, path: [{ at: 0, x: 1e8 }] }] },
  ]) expect(() => validateNativeProps({ ...props, ...patch }, 2000)).toThrow()
})

test('reject external and malformed binary resources before an editor renderer opens', () => {
  for (const patch of [
    { images: [{ uri: 'https://invalid.example/image.png' }] },
    { images: [{ uri: 'data:image/png;base64,QUJD' }] },
    { buffers: [{ byteLength: 1, uri: 'file.bin' }] },
    { buffers: [{ byteLength: 8 }] },
    { bufferViews: [{ buffer: 0, byteLength: 400 }] },
    { accessors: [{ count: 1e12 }] },
    { nodes: [{ children: [1] }, { children: [0] }] },
    { nodes: [{ extras: { stageObjectId: 'spoof' } }] },
  ]) expect(() => encodeNativeGLB(glb(patch))).toThrow()
})

test('GLB accessor checks cover packed and interleaved arrays, including their last stride', () => {
  const bin = new Uint8Array(128)
  const encode = (accessor = {}, slice = {}) => encodeNativeGLB(glb({
    bufferViews: [{ buffer: 0, byteLength: 128, ...slice }],
    accessors: [{ type: 'VEC3', componentType: 5126, count: 3, bufferView: 0, ...accessor }],
  }, bin))
  expect(encode({ byteOffset: 92 })).toBeTruthy()
  expect(encode({ byteOffset: 4 }, { byteStride: 16, byteLength: 48 })).toBeTruthy()
  for (const accessor of [
    { byteOffset: 99 }, { byteOffset: 1 }, { byteOffset: 96 }, { byteOffset: -4 }, { bufferView: 1 },
    { count: 11 }, { type: 'VECTOR' }, { componentType: 5124 }, { normalized: true },
  ]) expect(() => encode(accessor)).toThrow()
  for (const slice of [
    { byteOffset: 1, byteLength: 64 }, { byteStride: 8 }, { byteStride: 13 }, { byteStride: 16, byteLength: 44 },
  ]) expect(() => encode({}, slice)).toThrow()
})

test('sparse GLB replacements need valid, ordered indices and sufficient data', () => {
  const encode = (tail: number, byteLength = 24) => {
    const bin = new Uint8Array(28)
    bin[1] = tail
    return encodeNativeGLB(glb({
      bufferViews: [{ buffer: 0, byteLength: 2 }, { buffer: 0, byteOffset: 4, byteLength }],
      accessors: [{ type: 'VEC3', componentType: 5126, count: 3,
        sparse: { count: 2, indices: { bufferView: 0, componentType: 5121 }, values: { bufferView: 1 } } }],
    }, bin))
  }
  expect(encode(2)).toBeTruthy()
  expect(() => encode(0)).toThrow()
  expect(() => encode(3)).toThrow()
  expect(() => encode(2, 20)).toThrow()
})

test('cached model bytes survive cloning but mutable overrides and changed assets are always rechecked', () => {
  const data = encodeNativeGLB(glb())
  const item: SceneObject = { id: 'model', kind: 'model', position: [0, 0, 0], glb: data }
  const value = { ...scene, objects: [item] }
  const decoder = vi.spyOn(globalThis, 'atob')
  validateNativeProps(value, 2000)
  validateNativeProps(structuredClone(value), 2000)
  expect(decoder).not.toHaveBeenCalled()
  item.materialOverrides = { version: 1, slots: {} }
  validateNativeProps(value, 2000)
  item.materialOverrides.slots['material:0'] = { color: '#ffffff' }
  expect(() => validateNativeProps(value, 2000)).toThrow()
  delete item.materialOverrides
  item.glb = 'QUJD'
  expect(() => validateNativeProps(value, 2000)).toThrow()
  expect(decoder).toHaveBeenCalledTimes(1)
})

test('a storm without keys keeps live Studio edits on the existing renderer', () => {
  const props = validateNativeProps({ ...scene, storm: { intensity: 1, seed: 2 } }, 2000)
  const state = liveScene(props)
  expect(Object.hasOwn(state.storm!, 'keys')).toBe(false)
  const next = structuredClone(props)
  next.lighting = { fill: 1 }
  expect(refreshScene(state, next)).toBe(true)
  expect(refreshScene(state, structuredClone(props))).toBe(true)
})

test('live weather reuses the render pass while history retains the old atmosphere', () => {
  const props = validateNativeProps({ ...scene, atmosphere: { outdoors: outdoorDefaults() } }, 2000)
  const state = liveScene(props)
  const settings = state.atmosphere!.outdoors!
  const next = structuredClone(props)
  next.atmosphere!.outdoors!.rain = .5
  expect(refreshScene(state, next)).toBe(true)
  expect(state.atmosphere!.outdoors).toBe(settings)
  expect(settings.rain).toBe(.5)
  expect(props.atmosphere!.outdoors!.rain).toBe(0)
  expect(refreshScene(state, props)).toBe(true)
  expect(settings.rain).toBe(0)
  expect(refreshScene(state, { ...props, atmosphere: { sky: '#aaaaaa' } })).toBe(false)
})

test('live edits preserve actor and renderer bindings, structural changes request a rebuild', () => {
  const props = validateNativeProps({ ...scene, atmosphere: { sunPower: 3 },
    objects: [{ id: 'mesh', kind: 'model', position: [1, 0, 0], glb: encodeNativeGLB(glb()) }] }, 2000)
  const state = liveScene(props)
  const [model] = props.objects!
  const cast = state.actors[0]!
  const objects = state.objects
  const next = structuredClone(props)
  next.actors[0]!.path![0]!.x = 9
  next.objects![0]!.position[1] = 4
  next.atmosphere = { sky: '#eeeeee' }
  delete next.lighting
  expect(refreshScene(state, next)).toBe(true)
  expect(state.actors[0]).toBe(cast)
  expect(cast.path![0]!.x).toBe(9)
  expect(state.objects).toBe(objects)
  expect(objects[0]!.position[1]).toBe(4)
  expect(state.atmosphere).toEqual(next.atmosphere)
  expect(state.lighting).toEqual({})
  expect(model!.position[1]).toBe(0)
  expect(actor.path![0]!.x).toBe(1)
  expect(refreshScene(state, { ...next, skeleton: true })).toBe(false)
  expect(refreshScene(state, { ...next, objects: [] })).toBe(false)
  expect(refreshScene(state, { ...next, actors: [{ ...actor, look: { kind: 'roblox' } }] })).toBe(false)
})

test('native layers allow lightweight additions with separate model and emitter budgets', () => {
  const items = Array.from({ length: 81920 }, (_, i) => ({ id: 'tile' + i, kind: 'box', position: [0, 0, 0] }))
  const props = { ...scene, objects: items }
  expect(validateNativeProps(props, 2000)).toBe(props)
  expect(() => validateNativeProps({ ...props, objects: [...items, items[0]] }, 2000)).toThrow('81920')
  for (const kind of ['particles', 'light', 'model']) {
    const objects = items.slice(0, 20481).map(item => ({ ...item, kind }))
    expect(() => validateNativeProps({ ...props, objects }, 2000)).toThrow('20480')
  }
})

test('native authored lighting, actors, particles and depth accept the ceiling and reject overflow', () => {
  const lamps = Array.from({ length: 81 }, (_, i) => ({ id: 'p' + i, kind: 'light', position: [i, 0, 0] }))
  const actors = Array.from({ length: 321 }, (_, i) => ({ ...actor, id: 'a' + i }))
  const chain = Array.from({ length: 82 }, (_, i) => ({
    id: 'g' + i, kind: 'group', position: [i, 0, 0], ...(i && { parent: 'g' + (i - 1) }),
  }))
  const sparks = (count: number) => ({ id: 'dust', position: [0, 0, 0], kind: 'particles',
    particle: { count, speed: 1, spread: 1, size: 1 } })
  const check = (patch: object) => () => validateNativeProps({ ...scene, ...patch }, 2000)
  expect(check({ objects: [...lamps.slice(1), ...chain.slice(0, 81), sparks(40960)], actors: actors.slice(1) })).not.toThrow()
  expect(check({ objects: lamps })).toThrow()
  expect(check({ actors })).toThrow()
  expect(check({ objects: chain })).toThrow()
  expect(check({ objects: [sparks(40961)] })).toThrow()
})

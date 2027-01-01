import { expect, test } from 'vitest'
import type { SceneObject } from '../src/rig/compositor.ts'
import { dragSpace, setKey, MAX_TRACK_KEYS } from '../src/scene-authoring.ts'
import { fromCatalog, openProject } from '../src/project.ts'

const props = {
  actors: [],
  objects: [{ id: 'cube', kind: 'box', position: [0, 0, 0] }],
  shots: [{ at: 0, from: [0, 0, 4], to: [0, 0, 0] }],
}
const data = {
  version: 1,
  width: 640,
  height: 360,
  background: '#ffffff',
  name: 'Box',
  duration: 4000,
  props,
}

test('turn plain scene data into an editable project using the local adapter', () => {
  const { document } = fromCatalog(data, 4000, 'La caja')
  expect(document.scenes[0]!.layers[0]!.props?.background).toBe(data.background)
  expect(document.name).toBe('La caja')
  expect(document.components.Characters!.source).toContain('createShow')
  const credits = { author: 'Stage Assets' }
  const saved = JSON.parse(JSON.stringify({ ...document, credits }))
  expect(openProject(saved).document).toEqual(saved)
  saved.components.Characters.source = '<script>throw 0</script>'
  expect(() => openProject(saved)).toThrow()
})

test('fail closed on remote modules, shader packs, mismatched duration or invalid embedded data', () => {
  for (const patch of [
    { version: 2 },
    { duration: 1 },
    { width: 9000 },
    { components: {} },
    { modules: {} },
    { props: { ...props, shaderPack: {} } },
    { props: { ...props, actors: [{}] } },
    { props: { ...props, objects: [] } },
    {
      props: {
        ...props,
        objects: [{ ...props.objects[0], kind: 'model', glb: 'https://invalid.example/file.glb' }],
      },
    },
    { props: { ...props, shots: [{ ...props.shots[0], at: 4100 }] } },
  ]) {
    expect(() => fromCatalog({ ...data, ...patch }, 4000, 'Box')).toThrow()
  }
})

test('catalog and serialized snapshots agree on timing and background', () => {
  for (const duration of [1, 15, 16.5, 3600001]) {
    expect(() => fromCatalog({ ...data, duration }, duration, 'Demo')).toThrow()
  }
  for (const duration of [16, 3600000]) {
    const project = fromCatalog({ ...data, duration }, duration, 'Demo')
    const saved = openProject(JSON.parse(JSON.stringify(project.document)))
    expect(saved.scene.duration).toBe(duration)
    expect(saved.props.background).toBe(data.background)
  }
})

test('full tracks accept replacements but never emit an unreadable 10241st key', () => {
  const shots = Array.from({ length: MAX_TRACK_KEYS }, (_, i) => ({ ...props.shots[0]!, at: i + 1 }))
  for (const at of [0, MAX_TRACK_KEYS + 1]) setKey(shots, { ...shots[0]!, at })
  expect(shots).toHaveLength(MAX_TRACK_KEYS)
  setKey(shots, { ...shots[0]!, at: 20, from: [1, 2, 3] })
  expect(shots[19]!.from).toEqual([1, 2, 3])
  const project = fromCatalog({ ...data, duration: 12000, props: { ...props, shots } }, 12000, 'Demo')
  expect(openProject(JSON.parse(JSON.stringify(project.document))).props.shots).toHaveLength(MAX_TRACK_KEYS)
})

test('map world drag offsets through nested groups without translating or normalizing them', () => {
  const outer: SceneObject = {
    id: 'outer',
    kind: 'group',
    position: [20, 0, 0],
    rotation: [0, 90, 0],
    scale: [1, 1, 2],
  }
  const inner: SceneObject = {
    id: 'inner',
    kind: 'group',
    parent: 'outer',
    position: [0, 8, 3],
    rotation: [90, 0, 0],
    scale: [1, 3, 1],
  }
  const child: SceneObject = { id: 'child', kind: 'box', position: [2, 3, 1], parent: 'inner' }
  const items = [outer, inner, child]
  const [x, y, z] = dragSpace(items, child, 0)([6, 0, 0])
  expect(x).toBeCloseTo(0)
  expect(y).toBeCloseTo(1)
  expect(z).toBeCloseTo(0)
  expect(dragSpace(items, outer, 0)([6, 2, 4])).toEqual([6, 2, 4])
})

test('catalog and portable files share the large scene limit with a separate complex object cap', () => {
  const objects = Array.from({ length: 81920 }, (_, i) => ({ id: 'tile' + i, kind: 'box', position: [i, 0, 0] }))
  const source = { ...data, props: { ...props, objects } }
  const { document } = fromCatalog(source, 4000, 'Tiles')
  expect(openProject(document).props.objects).toHaveLength(81920)
  objects.push({ id: 'extra', kind: 'plane', position: [0, 0, 0] })
  expect(() => fromCatalog(source, 4000, 'Tiles')).toThrow('81920')
  const spheres = objects.slice(0, 20481).map(item => ({ ...item, kind: 'sphere' }))
  expect(() => fromCatalog({ ...source, props: { ...props, objects: spheres } }, 4000, 'Tiles')).toThrow('20480')
})

test('only a loader-supplied, time-bounded MPEG-1 Layer III stream becomes an embedded scene clip', () => {
  // Each silent 48 kHz frame occupies 24 ms. Alternate bitrates and padding.
  const frames = Array.from({ length: 168 }, (_, i) => {
    const bytes = Buffer.alloc(i % 2 ? 384 : 481)
    bytes.set([0xff, 0xfb, i % 2 ? 0x94 : 0xa6, 0])
    return bytes
  })
  const id3 = Buffer.from([73, 68, 51, 4, 0, 0, 0, 0, 0, 1, 0])
  const mp3 = Buffer.concat([id3, ...frames])
  const read = (audio: unknown) => fromCatalog({ ...data, audio }, 4000, 'Example')
  const { document } = read(new Uint8Array(mp3))
  const expected = [{ id: 'soundtrack', src: 'data:audio/mpeg;base64,' + mp3.toString('base64'), loop: true }]
  expect(document.scenes[0]!.audio).toEqual(expected)
  expect(openProject(JSON.parse(JSON.stringify(document))).scene.audio).toEqual(expected)
  expect(fromCatalog(data, 4000, 'Silent').scene.audio).toBeUndefined()
  const damaged = (offset: number, byte: number) => {
    const copy = new Uint8Array(mp3)
    copy[offset] = byte
    return copy
  }
  for (const invalid of [
    expected, expected[0]!.src, 'https://example.org/audio.mp3', Array.from(id3), null,
    mp3.subarray(0, mp3.length - 1), Buffer.concat(frames.slice(8)),
    damaged(3, 5), damaged(7, 128), damaged(11, 0), damaged(12, 0xf9),
    damaged(13, 0x04), damaged(13, 0xf4), damaged(13, 0x9c), damaged(13, 0xa2),
  ]) expect(() => read(invalid)).toThrow()
})

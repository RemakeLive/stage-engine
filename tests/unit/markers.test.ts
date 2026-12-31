import { expect, test } from 'vitest'
import { createTracks, markerTimes, offsetOf, sampleTracks, timedMotions, validateDocument, type Layer, type Motion } from '../../src/index.ts'

const cue: Motion = { target: 'shell', channel: 'exit', marker: 'release', duration: 700, delay: 200, elements: 9, spread: 1020, ease: 'linear', properties: { amount: [0, 1] } }
const markers = { release: { after: 'assembly', offset: 1700 }, assembly: 1000 }
const layer = { id: 'motor', component: 'Motor', markers, motions: [cue] }
const validate = (changes: Partial<Layer>) => validateDocument({
  version: 1, width: 800, height: 600, components: { Motor: { source: '<template />' } },
  scenes: [{ id: 'main', layers: [{ ...layer, ...changes }] }],
})

test('forward references and negative offsets resolve without rewriting the document', () => {
  expect(markerTimes({ ...markers, before: { after: 'release', offset: -200 } }).get('before')).toBe(2500)
  const original = validate({}).scenes[0]!.layers[0]!
  const motion = timedMotions(original)[0]!
  expect(original).toEqual(layer)
  expect(motion.delay).toBe(2900)
  const tracks = createTracks([motion]).get('shell')!.get('amount')!
  const sample = (time: number, index = 0) => sampleTracks(tracks, { time, steps: [], leaving: null }, index, 9)
  expect(sample(3250)).toBe(.5)
  expect(sample(3250, 8)).toBe(0)
  expect(sample(2700)).toBe(0)
  expect(sample(4270, 8)).toBe(.5)
})

test('the public resolver rejects invalid absolute times even without dependent markers', () => {
  for (const time of [-1, NaN, Infinity]) {
    expect(() => markerTimes({ start: time })).toThrow(/Invalid marker time: start/)
  }
  expect(markerTimes({ start: 0 }).get('start')).toBe(0)
})

test('invalid anchors, cycles and duplicate channels cannot enter the document', () => {
  expect(() => validate({ markers: {} })).toThrow(/unknown marker/)
  expect(() => validate({ markers: { release: { after: 'missing', offset: 2 } } })).toThrow(/Unknown marker/)
  expect(() => validate({ markers: { ...markers, assembly: { after: 'release', offset: 0 } } })).toThrow(/Circular/)
  expect(() => validate({ markers: { ...markers, release: { after: 'assembly', offset: -1001 } } })).toThrow(/Invalid marker/)
  expect(() => validate({ motions: [cue, cue] })).toThrow(/duplicate/)
  expect(() => validate({ motions: [{ ...cue, members: ['shell'] }] })).toThrow(/members/)
  expect(() => validate({ motions: [{ ...cue, elements: 1.5 }] })).toThrow(/integer/)
  expect(() => validate({ motions: [{ ...cue, at: 'end' }] })).toThrow(/requires a start/)
  expect(() => validate({ motions: [{ ...cue, marker: 'constructor' }] })).toThrow(/unknown marker/)
})

test('the group offsets used by the renderer are exact for first, last, center and singleton', () => {
  const offsets = (spreadFrom: Motion['spreadFrom'], count = 30) =>
    Array.from({ length: count }, (_, i) => Math.round(offsetOf({ ...cue, spread: 870, spreadFrom }, i, count)))
  expect(offsets('first')).toEqual(Array.from({ length: 30 }, (_, i) => i * 30))
  expect(offsets('last')).toEqual(offsets('first').reverse())
  expect(offsets('center')).toEqual(offsets('first').map(ms => Math.abs(2 * ms - 870)))
  expect(offsets('center', 1)).toEqual([0])
})

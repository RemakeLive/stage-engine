import { expect, test } from 'vitest'
import { sampleAudio, synthesize, validateDocument } from '../../src/index.ts'

const clip = { id: 'chime', src: 'https://media.example/chime.ogg', start: 100, offset: 500, volume: .8, fadeIn: 200, fadeOut: 100 }
const check = (audio: unknown[]) => validateDocument({ version: 1, width: 10, height: 10, components: {}, scenes: [{ id: 'main', layers: [], audio }] })

test('samples gain, trim, loops and exclusive end in scene time', () => {
  expect(sampleAudio(clip, 99, 1)).toBeNull()
  expect(sampleAudio(clip, 200, 1)).toEqual({ position: .6, gain: .4 })
  expect(sampleAudio(clip, 550, 1)?.gain).toBe(.4)
  expect(sampleAudio(clip, 600, 1)).toBeNull()
  expect(sampleAudio({ ...clip, loop: true }, 600, 1)).toEqual({ position: .5, gain: .8 })
  expect(sampleAudio({ ...clip, loop: true, end: 650 }, 600, 1)?.gain).toBe(.4)
  expect(sampleAudio({ ...clip, muted: true }, 300, 1)).toBeNull()
  expect(sampleAudio(clip, 300, .3)).toBeNull()
})

test('a trimmed clip ends or wraps at the exact millisecond boundary', () => {
  const trimmed = { ...clip, start: 0, offset: 100, fadeOut: 0 }
  expect(sampleAudio(trimmed, 299, .4)?.position).toBeCloseTo(.399)
  expect(sampleAudio(trimmed, 300, .4)).toBeNull()
  expect(sampleAudio({ ...trimmed, loop: true }, 300, .4)?.position).toBe(.1)
  expect(sampleAudio({ ...trimmed, loop: true }, 600, .4)?.position).toBe(.1)
})

test('synthesis writes signed mono PCM and a portable header', () => {
  const src = synthesize(100, t => t ? 2 : -2, 8000)
  check([{ ...clip, src }, { ...clip, id: 'url' }])
  const bytes = Buffer.from(src.split(',')[1]!, 'base64')
  expect(bytes.length).toBe(1644)
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE')
  expect(bytes.readUInt32LE(24)).toBe(8000)
  expect(bytes.readInt16LE(44)).toBe(-32767)
  expect(bytes.readInt16LE(46)).toBe(32767)
  expect(() => synthesize(Infinity, () => 0)).toThrow(RangeError)
})

test('rejects invalid sources, duplicates, windows and gains', () => {
  for (const src of ['http://music.example/a', 'https://user@music.example/a', 'data:audio/wav;base64,abc', 'data:text/plain;base64,YQ==']) {
    expect(() => check([{ ...clip, src }])).toThrow(/src/)
  }
  expect(() => check([clip, clip])).toThrow(/audio/)
  expect(() => check([{ ...clip, end: 100 }])).toThrow(/end/)
  expect(() => check([{ ...clip, volume: 2 }])).toThrow(/volume/)
})

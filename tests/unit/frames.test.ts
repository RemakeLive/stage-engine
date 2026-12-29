import { expect, test } from 'vitest'
import { frameSequence } from '../../playground/control/frames.ts'
import type { StageBundle } from '../../src/core/types.ts'

const engine: StageBundle['document'] = {
  version: 1, width: 1920, height: 1080,
  scenes: [{ id: 'motor', duration: 5400, loop: true, layers: [] }],
  sequence: { scenes: ['motor'], loop: true },
}

test('exports the half-open Engine interval at different frame rates', () => {
  for (const [fps, count] of [[60, 324], [30, 162]]) {
    const frames = frameSequence(engine, { fps })
    expect(frames.count).toBe(count)
    expect(frames.timeAt(0)).toBe(0)
    expect(frames.timeAt(frames.count - 1)).toBeLessThan(5400)
    expect(frames.timeAt(frames.count)).toBe(5400)
  }
  const partial = frameSequence(engine, { start: 1275, end: 1520, fps: 30, width: 960 })
  expect(partial).toMatchObject({ count: 8, width: 960, height: 540 })
  expect(partial.timeAt(0)).toBe(1275)
  expect(partial.timeAt(7)).toBeCloseTo(1508.333333)
})

test('rejects invalid ranges, unsupported durations and unbounded output', () => {
  expect(() => frameSequence({ ...engine, sequence: { scenes: ['motor', 'motor'] } }, {})).toThrow('duración finita')
  expect(() => frameSequence(engine, { end: 5401 })).toThrow('dentro de la secuencia')
  expect(() => frameSequence(engine, { fps: 121 })).toThrow('1 a 120')
  expect(() => frameSequence(engine, { width: 0 })).toThrow('ancho')
  expect(() => frameSequence({ ...engine, scenes: [{ id: 'motor', layers: [] }] }, {})).toThrow('duración finita')
  expect(() => frameSequence({ ...engine, scenes: [{ id: 'motor', duration: 600_000, layers: [] }] }, {})).toThrow('16 384')
})

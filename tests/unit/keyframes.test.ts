import { expect, test } from 'vitest'
import { editTime, pointsOf, sampler } from '../../playground/src/keyframe-sampling.ts'

test('materializing implied offsets preserves explicit timing and incoming easing', () => {
  const custom = { value: '30px', offset: .7, ease: 'outCubic' }
  const source = ['0px', { value: '10px' }, custom, '50px']
  const points = pointsOf(source)
  expect(points.map(p => p.offset)).toEqual([0, 1 / 3, .7, 1])
  expect(points[2]).toEqual(custom)
  expect(source[1]).toEqual({ value: '10px' })
})

test('only the last playable millisecond at the cut maps to the final stop', () => {
  expect(editTime(5399, 5400, 5400)).toBe(5400)
  expect(editTime(5398, 5400, 5400)).toBe(5398)
  expect(editTime(5399, 5400, 6400)).toBe(5399)
  expect(editTime(5399, 6400, 5400)).toBe(5399)
})

test('the local motion clock stays linear through overshoot and infinite alternate repeats', () => {
  const read = sampler({
    delay: 400, duration: 1000, repeat: 'infinite', alternate: true, ease: 'linear',
    properties: {
      scale: [0, { value: 1, ease: 'cubic-bezier(0.5, 2, 0.5, 2)' }],
      x: ['0px', '20px'],
    },
  })
  expect(read(500, 'scale').offset).toBe(.5)
  expect(read(500, 'scale').value).toBeGreaterThan(1)
  expect(read(1500, 'scale')).toEqual(read(500, 'scale'))
  expect(read(2250, 'x')).toEqual({ offset: .25, value: '5px' })
  expect(read(1750, 'x')).toEqual(read(2250, 'x'))
  expect(read(1000, 'x')).toEqual({ offset: 1, value: '20px' })
  expect(read(0, 'x')).toEqual({ offset: 0, value: '0px' })
})

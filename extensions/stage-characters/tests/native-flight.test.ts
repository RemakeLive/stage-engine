import { expect, test } from 'vitest'
import { Vector3 } from 'three'
import { advance, look } from '../src/native-flight.ts'

test('flight is time-based, normalizes diagonals and caps stalls', () => {
  for (const fps of [30, 60, 120]) {
    const p = new Vector3(), t = new Vector3(0, 0, -5)
    for (let i = 0; i < fps; i++) advance(p, t, new Set(['KeyW', 'KeyD']), 1000 / fps)
    expect(p.length()).toBeCloseTo(6)
    expect(p.x).toBeCloseTo(-p.z)
    expect(t.distanceTo(p)).toBeCloseTo(5)
    advance(p, t, new Set(['Space']), 5000)
    expect(p.y).toBeCloseTo(.6)
    advance(p, t, new Set(['ShiftRight']), 100)
    expect(p.y).toBeCloseTo(0)
  }
})

test('look turns around the eye and movement follows the new heading', () => {
  const p = new Vector3(), t = new Vector3(0, 0, -5)
  look(p, t, Math.PI / .008, 0)
  advance(p, t, new Set(['KeyW']), 100)
  expect(p.x).toBeCloseTo(.6)
  advance(p, t, new Set(['KeyS', 'KeyA', 'ShiftLeft']), 100)
  expect(p.x).toBeLessThan(.6)
  expect(p.z).toBeLessThan(0)
  expect(p.y).toBeLessThan(0)
  look(p, t, 0, -1e6)
  expect(t.distanceTo(p)).toBeCloseTo(5)
  expect(t.y - p.y).toBeLessThan(5)
  expect(t.y - p.y).toBeGreaterThan(4.9)
})

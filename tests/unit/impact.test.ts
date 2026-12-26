import { expect, test } from 'vitest'
import { colors, simulate } from '../../examples/impact/physics.ts'
import { note, mix } from '../../examples/impact/score.ts'

test('each approaching contact counts once per participant and replays identically', () => {
  const { paths, hits } = simulate()
  expect(hits).toEqual(simulate().hits)
  const counts = colors.map(() => 0)
  for (const h of hits) {
    expect(h.speed).toBeGreaterThan(0)
    counts[h.ball] = counts[h.ball]! + 1
    expect(h.count).toBe(counts[h.ball])
    if (h.other >= 0) counts[h.other] = counts[h.other]! + 1
    for (const index of [h.ball,h.other].filter(i => i >= 0)) {
      const p = paths[index]!.find(p => p.time === h.time)!
      expect(Math.hypot(h.x-p.x,h.y-p.y,h.z-p.z)).toBeCloseTo(.48,1)
    }
  }
  expect(hits).toHaveLength(162)
})

test('every contact produces a pitched transient at its exact sample on its own stem', () => {
  const { hits } = simulate()
  for (const h of hits) {
    const samples = mix([h],h.surface,8000)
    const start = 8*h.time
    expect(samples.subarray(start-16,start).some(Boolean)).toBe(false)
    expect(samples.subarray(start,start+16).some(Boolean)).toBe(true)
    expect(note(h)).not.toBe(note({ ...h, count: h.count+1 }))
  }
})

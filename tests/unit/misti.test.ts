import { expect, test } from 'vitest'
import { soundtrack } from '../../examples/webgl/sound.ts'

test('Misti reuses the two seismic arrivals for manual and timed tremors', () => {
  const { volcano, quake } = soundtrack()
  expect(volcano.slice(0, 4).map(clip => clip.start)).toEqual([0, 6600, 14000, 15600])
  const alert = quake[0]!
  expect(volcano[3]!.src).toBe(alert.src)
  expect(volcano[3]!.volume).toBeLessThan(1)
  const wav = Buffer.from(alert.src.split(',')[1]!, 'base64')
  const rate = wav.readUInt32LE(24)
  const energy = (ms: number) => {
    let sum = 0
    for (let i = 0; i < rate / 10; i++) sum += wav.readInt16LE(44 + 2 * (rate * ms / 1000 + i)) ** 2
    return sum
  }
  expect(energy(500)).toBeGreaterThan(energy(400))
  expect(energy(1700)).toBeGreaterThan(energy(500))
  expect(energy(5500)).toBeLessThan(energy(500))
})

test('Misti accents follow the counter, diagram markers and title, then fade before wrap', () => {
  const { volcano } = soundtrack()
  const peak = (id: string, ms: number) => {
    const clip = volcano.find(c => c.id === id)!
    const wav = Buffer.from(clip.src.split(',')[1]!, 'base64')
    const rate = wav.readUInt32LE(24)
    const offset = (ms - clip.start!) * rate / 1000
    let max = 0
    for (let i = 0; i < rate / 20; i++) max = Math.max(max, Math.abs(wav.readInt16LE(44 + 2 * (offset + i))))
    return max / 32768
  }
  expect(peak('title', 4450)).toBeGreaterThan(.1)
  for (const t of [9950, 10300, 10650]) expect(peak('diagram', t)).toBeGreaterThan(.09)
  expect(peak('impact', 16200)).toBeGreaterThan(.2)
  expect(peak('return', 23480)).toBeGreaterThan(.08)
  for (const clip of volcano) {
    expect(clip.end).toBeLessThanOrEqual(26000)
    expect(clip.fadeOut).toBeGreaterThan(0)
    expect(clip.fadeIn).toBeGreaterThan(0)
  }
})

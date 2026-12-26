import { synthesize } from '../../src/index.ts'
import { duration, type Impact, type Surface } from './physics.ts'

export function note(hit: Impact) {
  const steps = [0, 3, 5, 7, 10, 12, 15, 17]
  const root = { floor: 146.83, wall: 293.66, pair: 587.33 }[hit.surface]
  return root * 2 ** (steps[(hit.count - 1 + hit.ball * 3) % steps.length]! / 12)
}

export function mix(hits: Impact[], surface: Surface, rate = 22050) {
  const samples = new Float32Array(duration * rate / 1000)
  for (const hit of hits) {
    if (hit.surface !== surface) continue
    const start = Math.round(hit.time * rate / 1000)
    const hz = note(hit)
    const gain = .1 + .23 * Math.min(hit.speed / 12, 1)
    const decay = { floor: 6, wall: 10, pair: 4 }[surface]
    for (let i = 1; i < rate * 1.5 && start+i < samples.length; i++) {
      const t = i / rate, phase = 2 * Math.PI * hz * t
      const body = Math.sin(phase) + .32 * Math.sin(phase * 2.01) * Math.exp(-9*t)
      const attack = surface === 'floor' ? Math.sin(2*Math.PI*65*t) : Math.sin(phase*3.53)
      samples[start+i] = samples[start+i]! + gain * Math.min(1, t*650) * (body*Math.exp(-decay*t) + .72*attack*Math.exp(-32*t))
    }
  }
  return samples
}

export function render(hits: Impact[], surface: Surface, rate = 22050) {
  const samples = mix(hits, surface, rate)
  return synthesize(duration, t => samples[Math.round(t*rate)]! * Math.min(1,(duration/1000-t)*80), rate)
}

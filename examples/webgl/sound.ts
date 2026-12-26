import { synthesize } from '../../src/core/audio.ts'
import type { AudioClip } from '../../src/core/types.ts'

const rate = 16000
const tone = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t)
const ramp = (t: number) => Math.min(1, Math.max(0, t))
const ring = (age: number, decay: number) => ramp(age * 100) * Math.exp(-Math.max(0, age) * decay)

// Seeded filtered noise keeps the same gusts, fractures and aftershocks on replay.
function texture(seed: number) {
  let bass = 0, mid = 0, air = 0, crack = 0
  return () => {
    const noise = (seed = seed * 48271 % 2147483647) / 1073741823.5 - 1
    bass += .025 * (noise - bass)
    mid += .12 * (noise - mid)
    air += .42 * (noise - air)
    crack = noise > .998 ? 1 : crack * .989
    return { low: bass * 6, wind: (mid - bass) * 2, grit: (air - mid) * crack }
  }
}

function atmosphere(t: number, noise: ReturnType<typeof texture>) {
  const { wind, low } = noise()
  const gust = .55 + .22 * tone(.19, t) + .18 * tone(.33, t)
  const chord = tone(110, t) + .6 * tone(164.81, t) + .32 * tone(220.25, t)
  return (.035 * wind + .02 * low) * gust + .01 * chord
}

function strike(t: number, hz: number, decay = 5) {
  if (t < 0) return 0
  return ring(t, decay) * (tone(hz, t) + .42 * tone(hz * 2.01, t) + .18 * tone(hz * 3.97, t))
}

function summit(t: number, noise: ReturnType<typeof texture>) {
  const { wind } = noise()
  const reveal = t - 1.2
  const swell = Math.exp(-18 * reveal ** 2)
  const count = t - 2.4
  const tick = count >= 0 && count < .85 ? strike(count % .085, 740 + 45 * Math.floor(count / .085), 75) : 0
  return swell * (.12 * wind + .055 * tone(95 + 34 * t, t))
    + .16 * strike(reveal, 220, 2) + .1 * strike(reveal - .16, 330, 2)
    + .09 * tick + .15 * strike(count - .85, 659.25, 4)
}

function diagram(t: number, noise: ReturnType<typeof texture>) {
  const { wind } = noise()
  return .18 * ring(t, 7) * (wind + tone(330 - 80 * t, t))
    + .14 * (strike(t - .55, 880) + strike(t - .9, 659.25) + strike(t - 1.25, 440))
}

function impact(t: number, noise: ReturnType<typeof texture>) {
  const { grit, wind } = noise()
  return .32 * ring(t, 4) * (tone(64, t) + tone(145, t) + wind + grit) + .11 * strike(t - .17, 220)
}

function returnToSummit(t: number) {
  return .09 * strike(t, 440, 2) + .1 * strike(t - .24, 330, 2) + .12 * strike(t - .48, 220, 2)
}

function chamber(t: number, noise: ReturnType<typeof texture>) {
  const { wind, low, grit } = noise()
  const pulse = Math.exp(-6 * (t % 1.15)) * ramp((t % 1.15) * 40)
  const sweep = tone(165 - 12 * Math.min(t, 3), t)
  return .035 * low + .02 * wind + .1 * grit + .02 * sweep + pulse * .17 * tone(55, t)
}

function eruption(t: number, noise: ReturnType<typeof texture>) {
  const { wind, low, grit } = noise()
  const blast = ring(t - 1.45, 1.8) + .65 * ring(t - 3.35, 2) + .5 * ring(t - 5.6, 2)
  return .23 * Math.tanh((.09 + blast) * (low + .55 * wind) + 2 * grit + blast * tone(58, t))
}

function quake(t: number, noise: ReturnType<typeof texture>) {
  const { low, wind, grit } = noise()
  // P and S arrivals follow the envelopes of Seismograph.vue.
  const shock = .35 * ring(t - .5, 2) + ring(t - 1.7, .83) + .28 * ring(t - 3.2, 2)
  const ping = ring(t, 5) * tone(880, t) + ring(t - .19, 6) * tone(660, t)
  return .13 * ping + .42 * shock * Math.tanh(low + wind + 3 * grit + tone(72, t) + .5 * tone(144, t))
}

function track(id: string, name: string, start: number, length: number, fadeIn: number, fadeOut: number, sound: typeof atmosphere): AudioClip {
  const noise = texture(length + 11)
  const src = synthesize(length, t => sound(t, noise), rate)
  return { id, name, src, start, end: start + length, fadeIn, fadeOut }
}

export function soundtrack() {
  const tremor = track('tremor', 'Sismo · doble onda', 0, 6000, 10, 400, quake)
  return {
    volcano: [
      track('air', 'Cumbre · viento', 0, 26000, 800, 1100, atmosphere),
      track('core', 'Magma · pulso', 6600, 9000, 1400, 1200, chamber),
      track('blast', 'Erupción · roca', 14000, 9200, 1400, 1800, eruption),
      { ...tremor, start: 15600, end: 21600, volume: .35 },
      track('title', 'Misti · ascenso y contador', 1200, 4400, 10, 150, summit),
      track('diagram', 'Corte · tres marcas', 9400, 1900, 5, 100, diagram),
      track('impact', 'Rótulo · golpe', 16200, 1400, 5, 200, impact),
      track('return', 'Retorno · eco', 23000, 2600, 10, 450, returnToSummit),
    ],
    quake: [tremor],
  }
}

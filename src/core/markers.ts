import type { Layer, Motion } from './types.ts'

/** Resolve layer-local times iteratively so imported chains cannot exhaust the stack. */
export function markerTimes(markers: Layer['markers'] = {}) {
  const times = new Map<string, number>()
  for (const name of Object.keys(markers)) {
    const pending = new Set<string>()
    let key = name
    while (!times.has(key)) {
      if (!Object.hasOwn(markers, key)) throw new Error('Unknown marker: ' + key)
      if (pending.has(key)) throw new Error('Circular marker reference: ' + key)
      const marker = markers[key]!
      if (typeof marker === 'number') {
        if (!Number.isFinite(marker) || marker < 0) throw new Error('Invalid marker time: ' + key)
        times.set(key, marker)
        break
      }
      pending.add(key)
      key = marker.after
    }
    let time = times.get(key)!
    for (const id of [...pending].reverse()) {
      const marker = markers[id]!
      if (typeof marker !== 'number') time += marker.offset
      if (!Number.isFinite(time) || time < 0) throw new Error('Invalid marker time: ' + id)
      times.set(id, time)
    }
  }
  return times
}

export function motionDelay(motion: Motion, markers: ReadonlyMap<string, number>) {
  const delay = motion.delay ?? 0
  if (!motion.marker) return delay
  const base = markers.get(motion.marker)
  if (base === undefined) throw new Error('Unknown marker: ' + motion.marker)
  return base + delay
}

export function timedMotions(layer: Layer) {
  const times = markerTimes(layer.markers)
  return (layer.motions ?? []).map(m => m.marker ? { ...m, delay: motionDelay(m, times) } : m)
}

import { createTracks, sampleTracks, type Motion, type MotionStop, type MotionValue } from '../../src/index.ts'

export type Point = MotionStop & { offset: number }
export function pointsOf(stops: (MotionValue | MotionStop)[]): Point[] {
  return stops.map((stop, i) => {
    const point = typeof stop === 'object' ? stop : { value: stop }
    return { ...point, offset: point.offset ?? i / (stops.length - 1) }
  })
}

// Keep stops distinct during direct edits, including existing sub-millisecond gaps.
export function boundedTime(points: Point[], index: number, time: (offset: number) => number, ms: number) {
  const from = time(points[index]!.offset)
  const low = index > 0 ? Math.min(from, time(points[index - 1]!.offset) + 1) : time(0)
  const high = index + 1 < points.length ? Math.max(from, time(points[index + 1]!.offset) - 1) : time(1)
  return Math.min(high, Math.max(low, ms))
}

// A cut belongs to the next chapter. An editor at its last playable millisecond
// must still address the actual end stop, not create a near-duplicate.
export function editTime(ms: number, end: number, duration: number) {
  return end === duration && ms === end - 1 ? end : ms
}

// The player owns the mapping from time to iteration, including alternate and
// infinite repeats. A linear companion track exposes that mapping for the graph.
export function sampler(motion: Motion) {
  const values = { ...motion, at: 'start' as const, delay: 0, target: 'values' }
  const cycle = { ...values, target: 'clock', ease: 'linear', properties: { offset: [0, 1] } }
  const tracks = createTracks([values, cycle])
  const offsets = tracks.get('clock')!.get('offset')!
  const properties = tracks.get('values')!
  return (ms: number, key: string) => {
    const clock = { time: ms, leaving: null, steps: [] }
    return {
      offset: Number(sampleTracks(offsets, clock)),
      value: sampleTracks(properties.get(key)!, clock)!,
    }
  }
}

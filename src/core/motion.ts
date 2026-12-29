import { DEFAULT_MOTION_EASING, parseEasing, type Easing } from './easing.ts'
import { interpolator } from './interpolate.ts'
import type { Layer, Motion, MotionValue, Scene } from './types.ts'

interface Segment {
  from: number
  to: number
  ease: Easing
  value: (progress: number) => MotionValue
}

export interface Track {
  motion: Motion
  segments: Segment[]
}

/** Tracks grouped by target and property. */
export type TrackMap = Map<string, Map<string, Track[]>>

/** Time of a layer at one instant. */
export interface LayerClock {
  time: number
  /** Elapsed time since the exit began. Negative before it. `null` while the end is unknown. */
  leaving: number | null
  /** Time since each step was reached. */
  steps: number[]
}

/** Time a motion occupies after its anchor, or Infinity. */
export function motionLength(motion: Motion) {
  const count = motion.repeat === 'infinite' ? Infinity : (motion.repeat ?? 1)
  return (motion.delay ?? 0) + (motion.spread ?? 0) + motion.duration * count
}

export function exitLength(layer: Layer) {
  let length = 0
  for (const motion of layer.motions ?? []) {
    if (motion.at === 'end') length = Math.max(length, motionLength(motion))
  }
  return length
}

export function sceneExitLength(scene: Scene) {
  return Math.max(0, ...scene.layers.filter(layer => !layer.hidden).map(exitLength))
}

export function sceneSteps(scene: Scene) {
  let steps = 0
  for (const layer of scene.layers) {
    if (layer.hidden) continue
    for (const { at } of layer.motions ?? []) if (typeof at === 'number') steps = Math.max(steps, at)
  }
  return steps
}

export function createTracks(motions: Motion[]): TrackMap {
  const targets: TrackMap = new Map()
  for (const motion of motions) {
    const target = motion.target ?? 'root'
    const properties = targets.get(target) ?? new Map<string, Track[]>()
    targets.set(target, properties)
    for (const [property, values] of Object.entries(motion.properties)) {
      const stops = values.map((item, i) => {
        const stop = typeof item === 'object' ? item : { value: item }
        return { ...stop, offset: stop.offset ?? i / (values.length - 1) }
      })
      const segments = stops.slice(1).map((stop, i): Segment => ({
        from: stops[i]!.offset,
        to: stop.offset,
        ease: parseEasing(stop.ease ?? motion.ease ?? DEFAULT_MOTION_EASING)!,
        value: interpolator(stops[i]!.value, stop.value),
      }))
      properties.set(property, [...(properties.get(property) ?? []), { motion, segments }])
    }
  }
  return targets
}

function valueAt(segments: Segment[], progress: number) {
  const segment = segments.find(item => progress < item.to) ?? segments.at(-1)!
  const length = segment.to - segment.from
  const local = length > 0 ? (progress - segment.from) / length : 1
  return segment.value(segment.ease(Math.min(1, Math.max(0, local))))
}

export function offsetOf({ spread = 0, spreadFrom = 'first' }: Motion, index: number, count: number) {
  if (!spread || count < 2) return 0
  const position = index / (count - 1)
  if (spreadFrom === 'last') return spread * (1 - position)
  if (spreadFrom === 'center') return spread * Math.abs(position - 0.5) * 2
  return spread * position
}

function elapsedOf(motion: Motion, clock: LayerClock, index: number, count: number) {
  const { at = 'start' } = motion
  const offset = (motion.delay ?? 0) + offsetOf(motion, index, count)
  if (at === 'start') return clock.time - offset
  if (at === 'end') return clock.leaving === null ? null : clock.leaving - offset
  const reached = clock.steps[at - 1]
  // Later steps sort after earlier ones while none has been reached.
  return reached === undefined ? -1e12 * at - offset : reached - offset
}

function progressOf({ duration, repeat = 1, alternate }: Motion, elapsed: number, reduced: boolean) {
  const count = repeat === 'infinite' ? Infinity : repeat
  if (elapsed < 0) return 0
  if (reduced && count === Infinity) return 0
  const position = duration > 0 ? elapsed / duration : Infinity
  if (reduced || position >= count) return alternate && count % 2 === 0 ? 0 : 1
  const iteration = Math.floor(position)
  const progress = position - iteration
  return alternate && iteration % 2 ? 1 - progress : progress
}

/**
 * Value of a property at one instant. The motion that began last wins. Before the first one
 * begins, the element stays on its first value, except for exits, which do not hold anything back.
 */
export function sampleTracks(tracks: Track[], clock: LayerClock, index = 0, count = 1, reduced = false) {
  let current: Track | undefined
  let elapsed = 0
  for (const track of tracks) {
    const time = elapsedOf(track.motion, clock, index, count)
    if (time === null || (time < 0 && track.motion.at === 'end')) continue
    const better = !current || (time >= 0 ? elapsed < 0 || time <= elapsed : elapsed < 0 && time > elapsed)
    if (better) {
      current = track
      elapsed = time
    }
  }
  return current && valueAt(current.segments, progressOf(current.motion, elapsed, reduced))
}

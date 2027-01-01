// Keep this module usable by Studio without the optional renderer installed.
type Vec3 = [number, number, number]
export interface ObjectTransform { position: Vec3; rotation: Vec3; scale: Vec3 }

// Times are absolute layer milliseconds. An exit before entry wraps across
// the layer boundary. No timers, playback direction or accumulated state.
export interface Reveal {
  enter: number
  exit: number
  duration: number
  repeatMs?: number
  direction: 'up' | 'down' | 'right' | 'left'
  easing: 'linear' | 'smooth'
  distance: number
}

export function validReveal(value: unknown): value is Reveal {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as Reveal
  const time = (n: number) => Number.isFinite(n) && n >= 0 && n <= 3600000
  return Object.keys(value).every(k => ['enter','exit','duration','repeatMs','direction','easing','distance'].includes(k))
    && (r.repeatMs === undefined || (time(r.repeatMs) && r.repeatMs >= Math.max(r.exit, r.enter) + r.duration))
    && time(r.enter) && time(r.exit) && time(r.duration) && r.duration >= 1
    && Number.isFinite(r.distance) && r.distance >= 0 && r.distance <= 10000
    && ['up','down','left','right'].includes(r.direction) && ['linear','smooth'].includes(r.easing)
}

export function revealAmount(r: Reveal, time: number) {
  if (r.repeatMs) time %= r.repeatMs
  const ramp = (start: number) => Math.max(0, Math.min(1, (time - start) / r.duration))
  const a = ramp(r.enter), b = 1 - ramp(r.exit)
  const p = r.enter <= r.exit ? Math.min(a, b) : Math.max(a, b)
  return r.easing === 'linear' ? p : p * p * (3 - 2 * p)
}

/** Grow along a local axis and move along its parent-space counterpart.
 * A zero amount prunes the whole subtree from rendering and picking. */
export function revealPose(pose: ObjectTransform, r: Reveal | undefined, time: number): ObjectTransform | undefined {
  if (!r) return pose
  const p = revealAmount(r, time)
  if (!p) return
  if (p === 1) return pose
  const axis = r.direction === 'up' || r.direction === 'down' ? 1 : 0
  const sign = r.direction === 'up' || r.direction === 'right' ? 1 : -1
  const position = [...pose.position] as ObjectTransform['position']
  const scale = [...pose.scale] as ObjectTransform['scale']
  position[axis] -= sign * r.distance * (1 - p)
  scale[axis] *= p
  return { ...pose, position, scale }
}

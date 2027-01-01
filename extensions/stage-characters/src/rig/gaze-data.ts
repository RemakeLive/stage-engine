// Keep this module usable by Studio without the optional renderer installed.
type Vec3 = [number, number, number]

/** Head (and soft eye) tracking toward a world point or another scene object/actor. */
export interface GazeTarget {
  /** Absolute world point. */
  point?: Vec3
  /** Track another object's sampled transform. */
  object?: string
  /** Track another actor's path position (look at chest height). */
  actor?: string
}

export interface GazeKey extends GazeTarget {
  at: number
  strength?: number
}

export interface Gaze {
  target?: GazeTarget
  /** 0–1 blend of the look-at onto the posed head. Defaults to 1. */
  strength?: number
  keys?: GazeKey[]
}

function validateTarget(target: unknown, label: string) {
  if (!target || typeof target !== 'object' || Array.isArray(target)) throw Error(`Invalid ${label}`)
  const row = target as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['point', 'object', 'actor'].includes(key)) throw Error(`Unknown ${label} field`)
  }
  const hasPoint = row.point !== undefined
  const hasObject = row.object !== undefined
  const hasActor = row.actor !== undefined
  if (Number(hasPoint) + Number(hasObject) + Number(hasActor) !== 1)
    throw Error(`${label} needs exactly one of point, object or actor`)
  if (hasPoint) {
    if (!Array.isArray(row.point) || row.point.length !== 3 || !row.point.every(n => typeof n === 'number' && Number.isFinite(n)))
      throw Error(`Invalid ${label} point`)
  }
  if (hasObject && (typeof row.object !== 'string' || !row.object.length || row.object.length > 100))
    throw Error(`Invalid ${label} object`)
  if (hasActor && (typeof row.actor !== 'string' || !row.actor.length || row.actor.length > 100))
    throw Error(`Invalid ${label} actor`)
}

export function validateGaze(gaze: unknown, duration = 3_600_000): asserts gaze is Gaze {
  if (!gaze || typeof gaze !== 'object' || Array.isArray(gaze)) throw Error('Invalid gaze')
  const row = gaze as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['target', 'strength', 'keys'].includes(key)) throw Error('Unknown gaze field')
  }
  if (row.strength !== undefined && !(typeof row.strength === 'number' && row.strength >= 0 && row.strength <= 1))
    throw Error('Gaze strength must be within 0–1')
  if (row.target !== undefined) validateTarget(row.target, 'gaze target')
  if (row.keys !== undefined) {
    if (!Array.isArray(row.keys) || row.keys.length > 1024) throw Error('Invalid gaze keys')
    let last = -1
    for (const key of row.keys) {
      if (!key || typeof key !== 'object' || Array.isArray(key)) throw Error('Invalid gaze key')
      const k = key as Record<string, unknown>
      for (const name of Object.keys(k)) {
        if (!['at', 'strength', 'point', 'object', 'actor'].includes(name)) throw Error('Unknown gaze key field')
      }
      if (!(typeof k.at === 'number' && Number.isFinite(k.at) && k.at >= 0 && k.at <= duration && k.at > last))
        throw Error('Invalid gaze key time')
      last = k.at
      if (k.strength !== undefined && !(typeof k.strength === 'number' && k.strength >= 0 && k.strength <= 1))
        throw Error('Invalid gaze key strength')
      const target = { point: k.point, object: k.object, actor: k.actor }
      const defined = ['point', 'object', 'actor'].filter(name => k[name] !== undefined)
      if (defined.length) validateTarget(target, 'gaze key')
    }
  }
}

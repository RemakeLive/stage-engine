// Keep this module usable by Studio without the optional renderer installed.
type Vec3 = [number, number, number]

export interface StormKey {
  at: number
  intensity?: number
  position?: Vec3
  radius?: number
}

/** Scene-wide storm or hurricane. Absolute-time sampling for preview, scrubbing and offline renders. */
export interface StormOptions {
  /** 0 disables, 1 is the designed intensity, up to 2. */
  intensity?: number
  position?: Vec3
  radius?: number
  /** Deterministic seed for debris and lightning placement. */
  seed?: number
  keys?: StormKey[]
}

function validateVec(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(n => typeof n === 'number' && Number.isFinite(n))
}

export function validateStorm(storm: unknown, duration = 3_600_000): asserts storm is StormOptions {
  if (!storm || typeof storm !== 'object' || Array.isArray(storm)) throw Error('Invalid storm')
  const row = storm as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['intensity', 'position', 'radius', 'seed', 'keys'].includes(key)) throw Error('Unknown storm field')
  }
  if (row.intensity !== undefined && !(typeof row.intensity === 'number' && row.intensity >= 0 && row.intensity <= 2))
    throw Error('Storm intensity must be within 0–2')
  if (row.position !== undefined && !validateVec(row.position)) throw Error('Invalid storm position')
  if (row.radius !== undefined && !(typeof row.radius === 'number' && row.radius >= 1 && row.radius <= 500))
    throw Error('Storm radius must be within 1–500')
  if (row.seed !== undefined && !(typeof row.seed === 'number' && Number.isFinite(row.seed) && Number.isInteger(row.seed)
    && row.seed >= 0 && row.seed <= 1_000_000_000)) throw Error('Invalid storm seed')
  if (row.keys !== undefined) {
    if (!Array.isArray(row.keys) || row.keys.length > 1024) throw Error('Invalid storm keys')
    let last = -1
    for (const key of row.keys) {
      if (!key || typeof key !== 'object' || Array.isArray(key)) throw Error('Invalid storm key')
      const k = key as Record<string, unknown>
      for (const name of Object.keys(k)) {
        if (!['at', 'intensity', 'position', 'radius'].includes(name)) throw Error('Unknown storm key field')
      }
      if (!(typeof k.at === 'number' && Number.isFinite(k.at) && k.at >= 0 && k.at <= duration && k.at > last))
        throw Error('Invalid storm key time')
      last = k.at
      if (k.intensity !== undefined && !(typeof k.intensity === 'number' && k.intensity >= 0 && k.intensity <= 2))
        throw Error('Invalid storm key intensity')
      if (k.position !== undefined && !validateVec(k.position)) throw Error('Invalid storm key position')
      if (k.radius !== undefined && !(typeof k.radius === 'number' && k.radius >= 1 && k.radius <= 500))
        throw Error('Invalid storm key radius')
    }
  }
}

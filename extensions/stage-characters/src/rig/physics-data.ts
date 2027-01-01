/** Lightweight rigid-body channel for showreel debris. */
export interface ObjectPhysics {
  body: 'static' | 'dynamic'
  mass?: number
  friction?: number
  restitution?: number
  /**
   * Linear damping in 1/s. Each step multiplies velocity by `exp(-linearDamping · dt)`.
   * Default 0.5. Range 0–20.
   */
  linearDamping?: number
  /**
   * Angular damping in 1/s. Each step multiplies angular velocity by `exp(-angularDamping · dt)`.
   * Default 1. Range 0–20.
   */
  angularDamping?: number
}

export function validateObjectPhysics(physics: unknown): asserts physics is ObjectPhysics {
  if (!physics || typeof physics !== 'object' || Array.isArray(physics)) throw Error('Invalid physics')
  const row = physics as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['body', 'mass', 'friction', 'restitution', 'linearDamping', 'angularDamping'].includes(key))
      throw Error('Unknown physics field')
  }
  if (row.body !== 'static' && row.body !== 'dynamic') throw Error('Physics body must be static or dynamic')
  const ranges: Record<string, [number, number]> = {
    mass: [0.01, 1000], friction: [0, 1], restitution: [0, 1],
    linearDamping: [0, 20], angularDamping: [0, 20],
  }
  for (const [key, [lo, hi]] of Object.entries(ranges)) {
    if (row[key] === undefined) continue
    if (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || (row[key] as number) < lo || (row[key] as number) > hi)
      throw Error(`Physics ${key} must be within ${lo}–${hi}`)
  }
}

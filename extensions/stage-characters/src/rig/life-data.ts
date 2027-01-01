// Keep this module usable by Studio without the optional renderer installed.
/** Secondary motion for GLB animals that ship without clips. Absolute-time, seek-safe. */
export type LifeMode = 'flap' | 'walk' | 'hop' | 'swim'
export interface ProceduralLife {
  mode: LifeMode
  /** False restores the underlying clip or bind pose for this channel. Defaults to true. */
  enabled?: boolean
  /** Playback multiplier from −8 to 8. Zero freezes the pose at the phase. */
  rate?: number
  /** Motion size from 0 to 2. */
  amplitude?: number
  /** Millisecond offset added before rate scaling. */
  phaseMs?: number
}

export const lifeModes: LifeMode[] = ['flap', 'walk', 'hop', 'swim']

export function validateProceduralLife(life: unknown): asserts life is ProceduralLife {
  if (!life || typeof life !== 'object' || Array.isArray(life)) throw Error('Invalid procedural life')
  const row = life as Record<string, unknown>
  if (!lifeModes.includes(row.mode as LifeMode)) throw Error('Unknown procedural life mode')
  if (row.enabled !== undefined && typeof row.enabled !== 'boolean') throw Error('Invalid procedural life')
  for (const key of ['rate', 'amplitude', 'phaseMs'] as const) {
    if (row[key] === undefined) continue
    if (typeof row[key] !== 'number' || !Number.isFinite(row[key])) throw Error('Invalid procedural life')
  }
  if (row.rate !== undefined && (Math.abs(row.rate as number) > 8)) throw Error('Procedural life rate must be within ±8')
  if (row.amplitude !== undefined && ((row.amplitude as number) < 0 || (row.amplitude as number) > 2))
    throw Error('Procedural life amplitude must be within 0–2')
  if (row.phaseMs !== undefined && Math.abs(row.phaseMs as number) > 86_400_000)
    throw Error('Procedural life phase must be within ±1 day')
  for (const key of Object.keys(row)) {
    if (!['mode', 'enabled', 'rate', 'amplitude', 'phaseMs'].includes(key)) throw Error('Unknown procedural life field')
  }
}

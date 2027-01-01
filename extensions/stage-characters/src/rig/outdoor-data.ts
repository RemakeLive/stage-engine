import type { MaterialId } from './material-data.ts'

// Data shared with Studio without importing the optional WebGL renderer.
export interface OutdoorSlot {
  id: MaterialId
  name: string
  unlit: boolean
}

export interface SurfaceBinding {
  object: string
  material: MaterialId
}
export interface WaterSurface extends SurfaceBinding {
  /** Height in the Stage model's local coordinates, before parent transforms. */
  level: number
  ripples: number
  reflectivity: number
  reflection: 'sky' | 'planar'
}
export interface Outdoors {
  version: 1
  cycleMs: number
  /** Clockwise from -Z. Travel is the maximum excursion on either side, in degrees. */
  azimuth: number
  elevation: number
  travel: number
  clouds: number
  wind: number
  rain: number
  water?: WaterSurface
  /** Optional baked dome to suppress while the dynamic sky is active. */
  dome?: SurfaceBinding
}

export function outdoorDefaults(): Outdoors {
  return {
    version: 1,
    cycleMs: 20000,
    azimuth: 315,
    elevation: 35,
    travel: 12,
    clouds: 0.4,
    wind: 0.45,
    rain: 0,
  }
}

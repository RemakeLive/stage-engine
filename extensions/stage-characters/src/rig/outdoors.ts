import { decodeGLB, type SceneObject } from './compositor.ts'
import { surfaceIndices, type MaterialId } from './model-materials.ts'

import type { OutdoorSlot, Outdoors, SurfaceBinding } from './outdoor-data.ts'
export { outdoorDefaults, type OutdoorSlot, type Outdoors, type SurfaceBinding, type WaterSurface } from './outdoor-data.ts'

export function outdoorSlots(encoded: string) {
  const bytes = decodeGLB(encoded)
  const length = new DataView(bytes).getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length))) as Parameters<
    typeof surfaceIndices
  >[0]
  return outdoorSlotsFromDocument(doc)
}

export function outdoorSlotsFromDocument(doc: Parameters<typeof surfaceIndices>[0]): OutdoorSlot[] {
  return surfaceIndices(doc).flatMap((index) => {
    const material = doc.materials?.[index]
    if (!material) return []
    return [
      {
        id: ('material:' + index) as MaterialId,
        name: typeof material.name === 'string' ? material.name : '',
        unlit: !!material.extensions?.KHR_materials_unlit,
      },
    ]
  })
}

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid outdoor environment')
}
function fields(value: unknown, allowed: string[]) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => allowed.includes(key)),
  )
}
function range(n: number, min = 0, max = 1) {
  check(Number.isFinite(n) && n >= min && n <= max)
}

export function validateOutdoors(data: Outdoors, objects: SceneObject[], slotsOf = outdoorSlots) {
  fields(data, [
    'version',
    'cycleMs',
    'azimuth',
    'elevation',
    'travel',
    'clouds',
    'wind',
    'rain',
    'water',
    'dome',
  ])
  check(data.version === 1 && Number.isInteger(data.cycleMs))
  range(data.cycleMs, 1000, 3600000)
  range(data.azimuth, 0, 360)
  range(data.elevation, 1, 90)
  range(data.travel, 0, 180)
  range(data.clouds)
  range(data.wind)
  range(data.rain)
  const models = new Map<string, OutdoorSlot[]>()
  function surface(ref: SurfaceBinding) {
    const model = objects.find((o) => o.id === ref.object)
    check(model?.kind === 'model' && !model.voxel && model.glb)
    if (!models.has(model.id)) models.set(model.id, slotsOf(model.glb))
    const material = models.get(model.id)!.find((s) => s.id === ref.material)
    check(material)
    return material
  }
  const { water, dome } = data
  if (water !== undefined) {
    fields(water, ['object', 'material', 'level', 'ripples', 'reflectivity', 'reflection'])
    range(water.level, -500, 500)
    range(water.ripples)
    range(water.reflectivity)
    check((water.reflection === 'sky' || water.reflection === 'planar') && !surface(water).unlit)
  }
  if (dome !== undefined) {
    fields(dome, ['object', 'material'])
    surface(dome)
    check(!water || dome.object !== water.object || dome.material !== water.material)
  }
}

/** Absolute layer milliseconds. A loop seam, pause or reverse seek never integrates a delta. */
export function sampleOutdoors(data: Outdoors, time: number) {
  const phase = (time % data.cycleMs) / data.cycleMs
  const angle = phase * Math.PI * 2
  const heading = ((data.azimuth + data.travel * Math.sin(angle)) * Math.PI) / 180
  const altitude = (data.elevation * Math.PI) / 180
  const radius = Math.cos(altitude)
  return {
    phase,
    angle,
    sun: [Math.sin(heading) * radius, Math.sin(altitude), -Math.cos(heading) * radius] as const,
    cover: data.clouds + (1 - data.clouds) * data.rain * 0.8,
    daylight: (1 - 0.34 * data.clouds) * (1 - 0.62 * data.rain),
  }
}

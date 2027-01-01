import { catalogAudio } from './catalog-audio.ts'
import { checkObjectBudget } from './object-budget.ts'
import { resolveGrade } from './rig/grade.ts'

const MiB = 1024 * 1024
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Unsupported Stage 3D project')
}

function expand(objects: Record<string, unknown>[], models: unknown) {
  check(Array.isArray(models) && models.length <= objects.length)
  const used = new Set<number>()
  let bytes = 0
  const result = objects.map(item => {
    const { modelIndex, ...rest } = item
    check(!('glb' in item))
    if (item.kind !== 'model') {
      check(modelIndex === undefined)
      return item
    }
    check(typeof modelIndex === 'number' && Number.isSafeInteger(modelIndex) &&
      modelIndex >= 0 && modelIndex < models.length)
    used.add(modelIndex)
    const glb: unknown = models[modelIndex]
    check(typeof glb === 'string' && glb.length > 0 && glb.length <= 4 * Math.ceil(8 * MiB / 3))
    // Count references before expanding. A table of repeated placements must
    // fit the decoded scene limit, even if the download itself is tiny.
    const decoded = glb.length / 4 * 3 - (glb.endsWith('==') ? 2 : glb.endsWith('=') ? 1 : 0)
    bytes += decoded
    check(Number.isInteger(decoded) && decoded > 0 && decoded <= 8 * MiB && bytes <= 32 * MiB)
    return { ...rest, glb }
  })
  check(used.size === models.length)
  return result
}

export function checkCredits(value: unknown) {
  if (value === undefined) return
  const { characters } = value as Record<string, unknown>
  check(characters && typeof characters === 'object' && Object.keys(value as object).length === 1)
  const { license, url } = characters as Record<string, unknown>
  check(typeof license === 'string' && license.length <= 16384 && typeof url === 'string' &&
    url.length <= 2048 && Object.keys(characters).length === 2)
  return { characters: { license, url } }
}

// Both entry points consume the same data envelope. The trusted adapter comes
// from the application. No component, URL, module or shader is taken from it.
export function catalogDocument(value: unknown, duration: number, title: string, adapter: string,
  format?: 'models-v2', credits?: unknown, layerName?: string) {
  const data = value as Record<string, unknown>
  const raw = data?.props as Record<string, unknown>
  const extended = format === 'models-v2'
  const fields = ['version', 'name', 'width', 'height', 'background', 'duration', 'props']
  if (extended) fields.push('models', 'grade', 'credits')
  const audio = !extended && data?.audio instanceof Uint8Array ? data.audio : undefined
  if (audio) fields.push('audio')
  check(data?.version === (extended ? 2 : 1) && data.duration === duration &&
    Number.isSafeInteger(duration) && duration >= 16 && duration <= 3600000 &&
    typeof data.name === 'string' && Object.keys(data).every(key => fields.includes(key)) &&
    typeof data.background === 'string' && /^#[0-9a-f]{6}$/i.test(data.background) &&
    Array.isArray(raw?.actors) && !raw.actors.length &&
    Array.isArray(raw.objects) && raw.objects.length &&
    Object.keys(raw).every(key =>
      ['actors', 'shots', 'objects', 'lighting', 'atmosphere', 'atmosphereKeys', 'captions', 'storm', 'vfx'].includes(key)) &&
    [data.width, data.height].every(n => Number.isInteger(n) && Number(n) > 0 && Number(n) <= 4096))
  checkObjectBudget(raw.objects)
  const props = {
    ...raw,
    objects: extended ? expand(raw.objects, data.models) : raw.objects,
    ...(data.grade !== undefined && { shaderPack: resolveGrade(data.grade) }),
    background: data.background,
  }
  if (extended) check(new Blob([JSON.stringify(props)]).size <= 48 * MiB)
  const attribution = checkCredits(data.credits ?? credits)
  return {
    version: 1,
    name: title,
    width: data.width,
    height: data.height,
    background: data.background,
    ...(attribution && { credits: attribution }),
    components: { Characters: { source: adapter } },
    scenes: [{
      id: 'main', start: 'load', loop: true, duration,
      ...(audio && { audio: catalogAudio(audio, duration) }),
      layers: [{ id: 'characters', component: 'Characters', ...(layerName && { name: layerName }), props }],
    }],
  }
}

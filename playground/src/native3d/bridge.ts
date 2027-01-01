import type { Layer, StageDocument } from '../../../src/index.ts'
import { free, findScene, editDocument } from '../../../src/control/commands.ts'
import { validateDocument, validateLayerProps } from '../../../src/core/validate.ts'
import { catalogDocument, checkCredits } from '../../../extensions/stage-characters/src/catalog-document.ts'
import { trustedGrade } from '../../../extensions/stage-characters/src/rig/grade.ts'
import { heldRates } from '../../../extensions/stage-characters/src/rig/held-rates.ts'
import source from '../../../extensions/stage-characters/src/Characters.vue?raw'
import type { Chapter, Project } from '../project-api.ts'
import { initialModel, validateModel, type Model } from './model.ts'
import { runtime, validator } from './runtime.ts'

// Isolate the WebGL surface during composition. Chromium can otherwise
// mirror an opaque 2D sibling's occluded rectangle into the exported frame.
const adapter = source.replaceAll('\r\n', '\n') + '\n<style scoped>canvas { filter: brightness(1) }</style>\n'

// The host only recognizes the shipped adapter. Project data never supplies an
// import path, renderer, or editor script. User SFCs stay in the isolated player.
export function nativeDocument(doc: StageDocument) {
  return doc.components.Stage3D?.source === adapter
}

// Ordinary Studio edits clone the entire document. Carry playback intent
// only for the same paused clip in the same scene, layer and model. Never
// override a historical snapshot's own speed when traveling through undo.
export function carryHeldRates(previous: StageDocument, next: StageDocument,
  rename?: { scene: string; layer?: string; to: string }) {
  if (!nativeDocument(previous) || !nativeDocument(next)) return
  for (const scene of previous.scenes) {
    for (const layer of scene.layers) {
      if (layer.component !== 'Stage3D') continue
      const before = (layer.props as unknown as Model).objects
      let replacements: Map<string, Model['objects'][number]> | undefined
      for (const object of before) {
        const held = object.animation
        if (!held || held.rate !== 0) continue
        const rate = heldRates.get(held)
        if (rate === undefined) continue
        if (!replacements) {
          const change = rename?.scene === scene.id ? rename : undefined
          const sceneId = change && !change.layer ? change.to : scene.id
          const layerId = change?.layer === layer.id ? change.to : layer.id
          const target = next.scenes.find(s => s.id === sceneId)?.layers
            .find(l => l.id === layerId && l.component === 'Stage3D')
          if (!target || layer.props === target.props || !Array.isArray(target.props?.objects)) break
          replacements = new Map((target.props as unknown as Model).objects.map(o => [o?.id, o]))
        }
        const model = replacements.get(object.id)
        const copy = model?.animation
        if (copy?.rate === 0 && !heldRates.has(copy) && copy.clip === held.clip &&
          copy.phaseMs === held.phaseMs && model?.glb === object.glb) heldRates.set(copy, rate)
      }
    }
  }
}

// Imported Characters files retain their layer IDs, layout, key times and
// credits. Only migrate the single, unmodified adapter we already ship.
export async function importProject(input: unknown) {
  const { credits, ...file } = input as Record<string, unknown>
  const document = validateDocument(file)
  const legacy = document.components.Characters?.source === source
  if (!legacy && !nativeDocument(document)) throw Error('Unsupported 3D adapter')
  if (legacy) {
    const scene = document.scenes[0]
    const layer = scene?.layers[0]
    if (Object.keys(document.components).length !== 1 || document.components.Characters!.controls ||
        document.scenes.length !== 1 || scene?.layers.length !== 1 || layer?.component !== 'Characters' ||
        !scene.duration || document.variants || layer.variant) throw Error('Incompatible 3D scene')
    const props = layer.props ?? {}
    const normalized = {
      background: document.background ?? '#cfe0ea', lighting: {}, objects: [], ...props,
      shots: Array.isArray(props.shots)
        ? props.shots.map(shot => ({ fov: 32, ...(shot as object) })) : props.shots,
    }
    const { validateNativeProps } = await runtime()
    validateNativeProps(normalized, scene.duration)
    document.components = { Stage3D: { source: adapter } }
    scene.layers = [{ ...layer, component: 'Stage3D', props: normalized as Layer['props'] }]
  }
  return { document: validateDocument(document), credits: checkCredits(credits) }
}

// Reuse the normal catalog adapter and native validation for every chapter.
// The recipe controls cameras and fades only. No source code crosses the API.
interface SequenceInput { parts: (Chapter & { data: unknown })[]; background: string }
async function sequenceProject({ parts, background }: SequenceInput, title: string) {
  const scenes: StageDocument['scenes'] = []
  let first: Awaited<ReturnType<typeof importProject>> | undefined
  for (const { project, duration, shots, fadeIn, fadeOut, data } of parts) {
    const doc = catalogDocument(data, project.duration, project.title.en, source, undefined, project.credits, project.layerName)
    Object.assign(doc.scenes[0]!.layers[0]!.props, { shots })
    const part = await importProject(doc)
    first ??= part
    if (part.document.width !== first.document.width || part.document.height !== first.document.height ||
        JSON.stringify(part.credits) !== JSON.stringify(first.credits)) throw Error('Incompatible sequence')
    const scene = part.document.scenes[0]!
    const layer = scene.layers[0]!
    layer.motions = []
    if (fadeIn) layer.motions.push({ at: 'start', duration: fadeIn, properties: { opacity: [0, 1] } })
    if (fadeOut) layer.motions.push({ at: 'end', duration: fadeOut, properties: { opacity: [1, 0] } })
    scenes.push({ ...scene, id: project.id, name: project.layerName ?? project.title.en,
      start: 'manual', loop: false, duration })
  }
  if (!first) throw Error('Empty sequence')
  const document = validateDocument({ ...first.document, name: title, background, scenes,
    sequence: { scenes: scenes.map(scene => scene.id), loop: true } })
  return { document, credits: first.credits }
}

export function catalogProject(input: unknown, entry: Project, title: string) {
  if (entry.format === 'sequence-v1') return sequenceProject(input as SequenceInput, title)
  return importProject(catalogDocument(input, entry.duration, title, source, entry.format, entry.credits, entry.layerName))
}

export function readFileProject(input: StageDocument & { credits?: unknown }) {
  if (input.components?.Characters?.source !== source) {
    if (!input.credits) return
    const { credits, ...file } = input
    return { document: validateDocument(structuredClone(file)), credits: checkCredits(credits) }
  }
  return importProject(structuredClone(input))
}

export async function prepareFile(input: StageDocument) {
  return await readFileProject(input) ?? { document: validateDocument(input) }
}

export function insertLayer(doc: StageDocument, scene: string) {
  const { layers } = findScene(doc, scene)
  if (doc.components.Stage3D && !nativeDocument(doc)) throw Error('Component name Stage3D already in use')
  const prepared = nativeDocument(doc) ? doc : editDocument(doc, 'set_component', { id: 'Stage3D', source: adapter })
  const id = free('stage3d', layers.map(layer => layer.id))
  const next = editDocument(prepared, 'add_layer', {
    scene, index: 0, layer: { id, name: 'Stage 3D', component: 'Stage3D', props: initialModel() },
  })
  carryHeldRates(doc, next)
  return next
}

// Only validated immutable Studio snapshots are memoized. Full document
// loads and explicit updates always recheck their input, including shaders.
const models = new WeakMap<Layer, Model>()

export function inspectModel(layer: Layer): Model {
  return models.get(layer) ?? readModel(layer)
}

export function validateInspectorEdit(layer: Layer) {
  validateLayerProps(layer, 'Stage3D')
  return checkModel(layer)
}

// A file may have been validated in the worker. Its first edit can reach
// the inspector while the viewport module is still loading on this page.
async function checkModel(layer: Layer) {
  if (!validator()) {
    try { readModel(layer); return } catch { await runtime() }
  }
  readModel(layer)
}

// Trimming or moving a clip must not erase keys beyond its visible range.
export function readModel(layer: Layer): Model {
  if (layer.variant !== undefined) throw Error('Stage 3D does not support variant overrides')
  if (!Array.isArray(layer.props?.objects) || !layer.props.lighting || !layer.props.background ||
      !Array.isArray(layer.props.shots) || layer.props.shots.some(shot => !(shot && typeof shot === 'object' && 'fov' in shot))) {
    throw Error('Invalid Stage 3D layer')
  }
  const validate = validator() ?? validateModel
  const model = validate(layer.props, 3_600_000)
  models.set(layer, model)
  return model
}

// Called only with the private worker result, before exposing it to the editor.
// Reuse that validation once. Future loads and history traversal still recheck.
const prepared = new WeakSet<StageDocument>()
export function acceptPrepared(doc: StageDocument) {
  if (!nativeDocument(doc)) return
  for (const scene of doc.scenes) for (const layer of scene.layers) {
    if (layer.component === 'Stage3D') models.set(layer, layer.props as unknown as Model)
  }
  prepared.add(doc)
}

export async function checkNativeLayers(doc: StageDocument) {
  if (prepared.delete(doc)) return
  if (!nativeDocument(doc)) return
  if (doc.components.Stage3D!.controls) throw Error('Stage 3D uses direct scene properties')
  for (const scene of doc.scenes) {
    for (const layer of scene.layers) {
      if (layer.component !== 'Stage3D') continue
      if (layer.props?.shaderPack !== undefined && !trustedGrade(layer.props.shaderPack)) {
        throw Error('Invalid Stage 3D shader. Use the standalone Stage 3D editor for custom effects.')
      }
      await checkModel(layer)
    }
  }
}

export function forgetUnusedAdapter(doc: StageDocument) {
  if (!nativeDocument(doc) || doc.scenes.some(s => s.layers.some(l => l.component === 'Stage3D'))) return
  if (!doc.variants?.some(v => v.component === 'Stage3D')) delete doc.components.Stage3D
}

let moduleSource: string | undefined
export async function playerModules(signal?: AbortSignal) {
  if (!moduleSource) {
    const response = await fetch(new URL('./stage-3d/studio-player.json', location.href), {
      mode: 'same-origin', redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    })
    if (!response.ok) throw Error('Stage 3D player unavailable')
    const data = await response.json()
    if (typeof data.moduleSource !== 'string') throw Error('Invalid Stage 3D player')
    moduleSource = data.moduleSource as string
  }
  return { 'stage-characters': moduleSource }
}

export { marks, title } from './model.ts'

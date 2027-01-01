import type { Layer, StageDocument } from '../../../src/index.ts'
import { free, findScene, editDocument } from '../../../src/control/commands.ts'
import source from '../../../extensions/stage-characters/src/Characters.vue?raw'
import { initialModel, validateModel } from './model.ts'

// Isolate the WebGL surface during composition. Chromium can otherwise
// mirror an opaque 2D sibling's occluded rectangle into the exported frame.
const adapter = source.replaceAll('\r\n', '\n') + '\n<style scoped>canvas { filter: brightness(1) }</style>\n'

// The host only recognizes the shipped adapter. Project data never supplies an
// import path, renderer, or editor script. User SFCs stay in the isolated player.
export function nativeDocument(doc: StageDocument) {
  return doc.components.Stage3D?.source === adapter
}

export function insertLayer(doc: StageDocument, scene: string) {
  const { layers } = findScene(doc, scene)
  if (doc.components.Stage3D && !nativeDocument(doc)) throw Error('Component name Stage3D already in use')
  const prepared = nativeDocument(doc) ? doc : editDocument(doc, 'set_component', { id: 'Stage3D', source: adapter })
  const id = free('stage3d', layers.map(layer => layer.id))
  return editDocument(prepared, 'add_layer', {
    scene, index: 0, layer: { id, name: 'Stage 3D', component: 'Stage3D', props: initialModel() },
  })
}

// Trimming or moving a clip must not erase keys beyond its visible range.
export function readModel(layer: Layer) {
  if (layer.variant !== undefined) throw Error('Stage 3D does not support variant overrides')
  return validateModel(layer.props, 3_600_000)
}

export function checkNativeLayers(doc: StageDocument) {
  if (!nativeDocument(doc)) return
  if (doc.components.Stage3D!.controls) throw Error('Stage 3D uses direct scene properties')
  for (const scene of doc.scenes) {
    for (const layer of scene.layers) if (layer.component === 'Stage3D') readModel(layer)
  }
}

export function forgetUnusedAdapter(doc: StageDocument) {
  if (!nativeDocument(doc) || doc.scenes.some(s => s.layers.some(l => l.component === 'Stage3D'))) return
  if (!doc.variants?.some(v => v.component === 'Stage3D')) delete doc.components.Stage3D
}

let moduleSource: string | undefined
export async function playerModules() {
  if (!moduleSource) {
    const response = await fetch(new URL('./stage-3d/studio-player.json', location.href), {
      mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) throw Error('Stage 3D player unavailable')
    const data = await response.json()
    if (typeof data.moduleSource !== 'string') throw Error('Invalid Stage 3D player')
    moduleSource = data.moduleSource as string
  }
  return { 'stage-characters': moduleSource }
}

export { marks, title } from './model.ts'

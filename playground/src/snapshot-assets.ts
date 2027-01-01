import type { Json, StageDocument } from '../../src/index.ts'

type Model = { [key: string]: Json; glb: string }
type Index = WeakMap<object, { slot: number; value: string }>
export type References = Map<Model, number>

function models(project: StageDocument, visit: (model: Model) => Model) {
  const scenes = project.scenes.map(scene => {
    const layers = scene.layers.map(layer => {
      const list = layer.props?.objects
      if (layer.component !== 'Stage3D' || !Array.isArray(list)) return layer
      const objects = list.map(item => item && typeof item === 'object' && 'glb' in item && typeof item.glb === 'string'
        ? visit(item as Model) : item)
      return { ...layer, props: { ...layer.props, objects } }
    })
    return { ...scene, layers }
  })
  return { ...project, scenes }
}

// Visit the same immutable native result on either side of postMessage.
// Keep at most 32 MiB of base64 text in one idle worker.
export function indexAssets(project: StageDocument) {
  const index: Index = new WeakMap()
  const slots: string[] = []
  let remaining = 32 * 1024 * 1024
  models(project, item => {
    if (item.glb.length >= 4096 && item.glb.length <= remaining) {
      index.set(item, { slot: slots.length, value: item.glb })
      slots.push(item.glb)
      remaining -= item.glb.length
    }
    return item
  })
  return { index, slots }
}

// The structured clone preserves references between Map keys and the
// snapshot. User JSON never supplies a slot or a reserved placeholder.
export function packSnapshot(project: StageDocument, index: Index) {
  const references: References = new Map()
  const packed = models(project, item => {
    const entry = index.get(item)
    if (!entry || entry.value !== item.glb) return item
    const copy = { ...item, glb: '' }
    references.set(copy, entry.slot)
    return copy
  })
  return { project: packed, references }
}

export function restoreAssets(references: References, slots: string[]) {
  for (const [item, slot] of references) {
    const value = slots[slot]
    if (value === undefined) throw Error('Missing native model')
    item.glb = value
  }
}

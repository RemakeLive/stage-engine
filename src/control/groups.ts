import type { Layer, LayerGroup, LayerLayout, Scene, StageDocument } from '../core/types.ts'
import { type ContentSizes, groupFor, groupVector, layoutFor, layoutKey, layoutScene } from '../core/layout.ts'

/** A gesture gives us document coordinates, even in a rotated group. Convert
 * only after resizing and reflow, so the final position stays under the pointer. */
export function groupEdit(scene: Scene, canvas: StageDocument, layer: Layer, source: LayerGroup, changes: Record<string, unknown>, sizes?: ContentSizes) {
  const key = layoutKey(canvas)
  const group = groupFor(source, canvas)
  const target = layer.layouts?.[key] ?? layer
  for (const field of ['x', 'y', 'rotate', 'scale', 'width', 'height'] as const) {
    const value = changes[field]
    if (value !== undefined && value !== null && typeof value !== 'number') throw new Error(field + ': expected a number')
  }
  for (const field of ['width', 'height', 'rotate', 'scale'] as const) {
    const value = changes[field] as number | null | undefined
    if (value === undefined) continue
    if (value === null) delete target[field]
    else if (field === 'rotate') target.rotate = value - (group.rotate ?? 0)
    else if (field === 'scale') target.scale = value / (group.scale ?? 1)
    else target[field] = value
    delete changes[field]
  }
  const stack = group.flow && group.flow !== 'free'
  const x = stack ? 'stackX' : 'x', y = stack ? 'stackY' : 'y'
  if (changes.x === null) delete target[x]
  if (changes.y === null) delete target[y]
  if (typeof changes.x === 'number' || typeof changes.y === 'number') {
    const current = layoutScene(scene, canvas, sizes).layers[scene.layers.indexOf(layer)]!
    const [dx, dy] = groupVector(
      typeof changes.x === 'number' ? changes.x - current.x! : 0,
      typeof changes.y === 'number' ? changes.y - current.y! : 0, group, true)
    const local = layoutFor(layer, canvas)
    if (dx) target[x] = (local[x] ?? 0) + dx
    if (dy) target[y] = (local[y] ?? 0) + dy
  }
  delete changes.x
  delete changes.y
}

/** Bake the composed pose for the base and every authored format before
 * detaching. Never derive one format from an already flattened sibling. */
export function detachGroup(scene: Scene, canvas: StageDocument, group: LayerGroup, sizes?: ContentSizes) {
  const members = scene.layers.filter(row => group.layers.includes(row.id))
  const formats = new Set([...Object.keys(group.layouts ?? {}), ...members.flatMap(row => Object.keys(row.layouts ?? {}))])
  const local = { ...scene, layers: members, groups: [group] }
  const base = layoutScene({
    ...local, groups: [{ ...group, layouts: undefined }], layers: members.map(row => ({ ...row, layouts: undefined })),
  }, canvas, formats.has(layoutKey(canvas)) ? undefined : sizes)
  const pose = ({ x, y, scale, rotate }: Layer): LayerLayout => ({ x, y, scale, rotate })
  const flat = members.map((row, index) => {
    const { layouts, stackX, stackY, ...rest } = row
    const layer: Layer = { ...rest, ...pose(base.layers[index]!) }
    return layer
  })
  for (const format of formats) {
    const [width = 0, height = 0] = format.split('x').map(Number)
    const projected = layoutScene(local, { width, height }, format === layoutKey(canvas) ? sizes : undefined)
    flat.forEach((row, index) => {
      const { stackX, stackY, ...rest } = members[index]!.layouts?.[format] ?? {}
      const layouts = row.layouts ??= {}
      layouts[format] = { ...rest, ...pose(projected.layers[index]!) }
    })
  }
  return flat
}

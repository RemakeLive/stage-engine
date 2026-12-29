import type { Anchor, Layer, LayerGroup, LayerLayout, Scene, StageDocument } from './types.ts'

type Canvas = Pick<StageDocument, 'width' | 'height'>

export const layoutFields = ['x', 'y', 'stackX', 'stackY', 'fitContent', 'width', 'height', 'justify', 'align', 'scale', 'rotate', 'opacity'] as const satisfies readonly (keyof LayerLayout)[]
export const layoutKey = (canvas: Canvas) => canvas.width + 'x' + canvas.height

/** Resolve at the document size, independent of the viewport, zoom or pixel ratio. */
export function layoutFor(layer: Layer, canvas: Canvas): Layer {
  const local = layer.layouts?.[layoutKey(canvas)]
  return local ? { ...layer, ...local } : layer
}

export const groupFields = ['flow', 'x', 'y', 'anchorX', 'anchorY', 'scale', 'rotate', 'align', 'gap', 'padding', 'reverse'] as const
export function groupFor(group: LayerGroup, canvas: Canvas) {
  const local = group.layouts?.[layoutKey(canvas)]
  return local ? { ...group, ...local } : group
}

const fraction = (anchor?: Anchor) => anchor === 'end' ? 1 : anchor === 'center' ? .5 : 0

/** Apply the group matrix to the box centre, preserving the CSS transform origin. */
export function groupVector(dx: number, dy: number, group: LayerGroup, inverse = false) {
  const angle = (group.rotate ?? 0) * Math.PI / 180 * (inverse ? -1 : 1)
  const scale = (group.scale ?? 1) ** (inverse ? -1 : 1)
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale
  return [dx * c - dy * s, dx * s + dy * c] as const
}

export type ContentSizes = ReadonlyMap<string, { width: number; height: number }>

/** Share the same projection in the editor and player. Measurements are per run, never authored. */
export function layoutScene(scene: Scene, canvas: Canvas, sizes?: ContentSizes): Scene {
  if (!sizes?.size && !scene.groups?.length && !scene.layers.some(row => row.layouts)) return scene
  const layers = scene.layers.map(row => {
    const layer = layoutFor(row, canvas)
    const size = layer.fitContent && sizes?.get(layer.id)
    return size ? { ...layer, width: size.width, height: size.height } : layer
  })
  if (scene.groups?.length) {
    const indices = new Map(layers.map((item, i) => [item.id, i]))
    for (const source of scene.groups) {
      const group = groupFor(source, canvas)
      const { flow = 'free', gap = 0, padding = 0 } = group
      const column = flow === 'column'
      const items = group.layers.map(id => {
        const index = indices.get(id)!
        const row = layers[index]!
        const width = row.width ?? canvas.width, height = row.height ?? canvas.height
        const scale = row.scale ?? 1
        return { index, row, width, height, main: (column ? height : width) * scale, cross: (column ? width : height) * scale }
      })
      if (group.reverse) items.reverse()
      const main = items.reduce((sum, item) => sum + item.main, (items.length - 1) * gap) + padding * 2
      const cross = items.reduce((max, item) => Math.max(max, item.cross), 0) + padding * 2
      const ax = fraction(group.anchorX), ay = fraction(group.anchorY)
      const pivotX = ax * canvas.width, pivotY = ay * canvas.height
      let cursor = padding
      for (const item of items) {
        const { index, row, width, height } = item
        let dx = (row.x ?? 0) + width / 2 - pivotX, dy = (row.y ?? 0) + height / 2 - pivotY
        if (flow !== 'free') {
          const along = cursor + item.main / 2
          const across = padding + item.cross / 2 + fraction(group.align) * (cross - 2 * padding - item.cross)
          dx = (column ? across - ax * cross : along - ax * main) + (row.stackX ?? 0)
          dy = (column ? along - ay * main : across - ay * cross) + (row.stackY ?? 0)
          cursor += gap + item.main
        }
        const [x, y] = groupVector(dx, dy, group)
        layers[index] = {
          ...row, x: pivotX + (group.x ?? 0) + x - width / 2, y: pivotY + (group.y ?? 0) + y - height / 2,
          scale: (row.scale ?? 1) * (group.scale ?? 1), rotate: (row.rotate ?? 0) + (group.rotate ?? 0),
        }
      }
    }
  }
  return { ...scene, layers }
}

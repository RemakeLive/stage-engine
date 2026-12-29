import type { Layer, LayerLayout, StageDocument } from './types.ts'

type Canvas = Pick<StageDocument, 'width' | 'height'>

export const layoutFields = ['x', 'y', 'width', 'height', 'justify', 'align', 'scale', 'rotate', 'opacity'] as const satisfies readonly (keyof LayerLayout)[]
export const layoutKey = (canvas: Canvas) => canvas.width + 'x' + canvas.height

/** Resolve at the document size, independent of the viewport, zoom or pixel ratio. */
export function layoutFor(layer: Layer, canvas: Canvas): Layer {
  const local = layer.layouts?.[layoutKey(canvas)]
  return local ? { ...layer, ...local } : layer
}

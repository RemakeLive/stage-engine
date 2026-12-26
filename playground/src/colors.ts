import type { Scene } from '../../src/index.ts'

const labels = ['#5fa8f5', '#f2b13c', '#58c79a', '#ef7f6b', '#b58df0', '#e98bc0', '#86c44f', '#4cc3cf']
/** Every layer keeps one colour in the list, the canvas and the timeline. */
export const labelOf = (scene: Scene | undefined, id: string | null) =>
  labels[Math.max(0, scene?.layers.findIndex(layer => layer.id === id) ?? 0) % labels.length]!

import type { Scene } from '../../src/index.ts'

const labels = ['#ebdf41', '#45e7b3', '#26e583', '#83e752', '#b8ec41', '#65c9fc', '#ff9d57', '#f091c9']
/** Every layer keeps one colour in the list, the canvas and the timeline. */
export const labelOf = (scene: Scene | undefined, id: string | null) =>
  labels[Math.max(0, scene?.layers.findIndex(layer => layer.id === id) ?? 0) % labels.length]!

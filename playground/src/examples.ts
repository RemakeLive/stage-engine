import type { Json, StageDocument } from '../../src/index.ts'
import animation from '../../examples/animation/document.ts'

export interface Example {
  document: StageDocument
  samples: Array<{ signal: string; data?: Json; button?: string }>
}

// A gallery label is enough to list large examples without loading their sources and fonts.
type GalleryItem = Example | { title: string; load: () => Promise<Example> }

function lazy(title: string, load: () => Promise<{ default: StageDocument; samples?: Example['samples'] }>): GalleryItem {
  return {
    title,
    async load() {
      const { default: document, samples = [] } = await load()
      return { document, samples }
    },
  }
}

export const examples: Record<string, GalleryItem> = {
  engine: lazy('Engine build', () => import('../../examples/engine/document.ts')),
  bridge: lazy('Dos orillas', () => import('../../examples/bridge/document.ts')),
  impact: lazy('Resonancia', () => import('../../examples/impact/document.ts')),
  music: lazy('Órbita', () => import('../../examples/music/document.ts')),
  animation: { document: animation, samples: [] },
  overlay: lazy('Tribuna Sur', () => import('../../examples/overlay/document.ts')),
  presentation: lazy('Línea 4', () => import('../../examples/presentation/document.ts')),
  webgl: lazy('Misti', () => import('../../examples/webgl/document.ts')),
  yoru: lazy('Yoru · A Night in Bloom', () => import('../../examples/yoru/document.ts')),
  nadir: lazy('NADIR', () => import('../../examples/nadir/document.ts')),
}

export function loadExample(name: string) {
  const item = examples[name]!
  return 'load' in item ? item.load() : item
}

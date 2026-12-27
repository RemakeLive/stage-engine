import impact from '../../examples/impact/document.ts'
import music from '../../examples/music/document.ts'
import type { Json, StageDocument } from '../../src/index.ts'
import animation from '../../examples/animation/document.ts'
import nadir, { samples as nadirSamples } from '../../examples/nadir/document.ts'
import overlay, { samples as overlaySamples } from '../../examples/overlay/document.ts'
import presentation from '../../examples/presentation/document.ts'
import webgl, { samples as webglSamples } from '../../examples/webgl/document.ts'

export interface Example {
  document: StageDocument
  samples: Array<{ signal: string; data?: Json; button?: string }>
}

// A gallery label is enough to list large examples without loading their sources and fonts.
type GalleryItem = Example | { title: string; load: () => Promise<Example> }

export const examples: Record<string, GalleryItem> = {
  impact: { document: impact, samples: [] },
  music: { document: music, samples: [] },
  animation: { document: animation, samples: [] },
  overlay: { document: overlay, samples: overlaySamples },
  presentation: { document: presentation, samples: [] },
  webgl: { document: webgl, samples: webglSamples },
  yoru: {
    title: 'Yoru · A Night in Bloom',
    load: async () => ({ document: (await import('../../examples/yoru/document.ts')).default, samples: [] }),
  },
  nadir: { document: nadir, samples: nadirSamples },
}

export function loadExample(name: string) {
  const item = examples[name]!
  return 'load' in item ? item.load() : item
}

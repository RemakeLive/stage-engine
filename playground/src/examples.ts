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

export const examples: Record<string, Example> = {
  impact: { document: impact, samples: [] },
  music: { document: music, samples: [] },
  animation: { document: animation, samples: [] },
  overlay: { document: overlay, samples: overlaySamples },
  presentation: { document: presentation, samples: [] },
  webgl: { document: webgl, samples: webglSamples },
  nadir: { document: nadir, samples: nadirSamples },
}

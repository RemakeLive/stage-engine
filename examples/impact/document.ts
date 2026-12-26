import type { AudioClip, StageDocument } from '../../src/index.ts'
import { archivo } from '../blocks/index.ts'
import { ceiling, colors, depth, duration, gravity, radius, simulate, width } from './physics.ts'
import { render } from './score.ts'
import source from './Resonance.vue?raw'

const { paths, hits } = simulate()
const names = { floor: 'Suelo · marimba', wall: 'Pared · cristal', pair: 'Esferas · campana' }
let stems: AudioClip[] | undefined
const document: StageDocument = {
  version: 1, name: 'Resonancia', width: 1920, height: 1080, styles: archivo,
  components: { resonance: { source } },
  scenes: [{ id: 'arena', duration,
    get audio() {
      return stems ??= (['floor', 'wall', 'pair'] as const).map(id => ({ id, name: names[id], volume: .8, src: render(hits, id) }))
    },
    layers: [{ id: 'arena', component: 'resonance', width: 1920, height: 1080,
      props: { ceiling, colors, paths, hits, gravity, radius, width, depth, duration } }],
  }], sequence: { scenes: ['arena'], loop: true },
}
export default document

import { enter, type Layer, type StageDocument } from '../../src/index.ts'
import sea from './01-mar.vue?raw'
import relief from './02-relieve.vue?raw'
import plankton from './03-plancton.vue?raw'
import sonar from './04-sonar.vue?raw'
import jellyfish from './05-medusa.vue?raw'
import mission from './06-mision.vue?raw'
import depth from './07-profundidad.vue?raw'
import spectrum from './08-espectro.vue?raw'
import contact from './09-contacto.vue?raw'
import path from './10-trayectoria.vue?raw'
import frame from './11-marco.vue?raw'
import reward from './12-recompensa.vue?raw'

const sources = { sea, relief, plankton, sonar, jellyfish, mission, depth, spectrum, contact, path, frame, reward }
const props = { name: 'Pelagia', gift: 'Medusa' }

export const samples = [
  { signal: 'gift', data: { name: 'Luna', gift: 'Rosa' } },
  { signal: 'gift', data: { name: 'Mateo', gift: 'Galaxia' } },
]

/** The twelve original components, unchanged. */
export default {
  version: 1, name: 'NADIR', width: 1920, height: 1080,
  components: Object.fromEntries(Object.entries(sources).map(([id, source]) => [id, { source }])),
  scenes: [
    {
      id: 'expedition', start: 'load',
      layers: Object.keys(sources).filter(id => id !== 'reward').map((id, i): Layer => ({
        id, component: id, justify: 'center', align: 'center',
        ...(['jellyfish', 'mission', 'contact'].includes(id) && { props }),
        motions: [enter('fade', { delay: i * 120, duration: 900 })],
      })),
    },
    {
      id: 'reward', start: { signal: 'gift' }, duration: 6000, overlap: 'queue',
      layers: [{
        id: 'reward', component: 'reward', justify: 'center', align: 'center',
        props: { name: { $from: 'name', default: '' }, gift: { $from: 'gift', default: '' }, duration: 6000 },
      }],
    },
  ],
} satisfies StageDocument

import { soundtrack } from './sound.ts'
import type { Json, Layer, StageDocument } from '../../src/index.ts'
import { archivo } from '../blocks/index.ts'
import caption from './Caption.vue?raw'
import seismograph from './Seismograph.vue?raw'
import volcano from './Volcano.vue?raw'

let score: ReturnType<typeof soundtrack> | undefined
export const samples: Array<{ signal: string; data: Json; button: string }> = [
  { signal: 'quake', button: 'Simular sismo', data: { magnitude: 5.4, label: 'Sismo cerca de Arequipa' } },
]

const words = (id: string, name: string, start: number, end: number, place: Partial<Layer>, chapter: string, title: string, text: string, altitude?: number): Layer => ({
  id, name, component: 'caption', start, end, width: 900, height: 300, align: 'end', props: { chapter, title, text, ...(altitude && { altitude }) }, ...place,
  motions: [{ at: 'end', duration: 360, ease: 'inQuart', properties: { y: [0, -50], opacity: [1, 0] } }],
})

/** One 26 second shot of a volcano in WebGL2. The relief is generated: it is not a survey of the real mountain. */
export default {
  version: 1, name: 'Misti', width: 1920, height: 1080, background: '#1c63d8', styles: archivo,
  components: { volcano: { source: volcano }, caption: { source: caption }, seismograph: { source: seismograph } },
  scenes: [
    {
      get audio() { return (score ??= soundtrack()).volcano },
      id: 'volcano', name: 'Volcán', duration: 26000, loop: true,
      layers: [
        { id: 'volcano', name: 'Escena 3D', component: 'volcano', props: { title: 'MISTI', labels: ['Cráter', 'Conducto', 'Cámara magmática'], day: '#1c63d8', night: '#14080d', quality: 1 } },
        words('height', 'Altura', 3600, 6900, { x: 82, y: 780, height: 240, align: 'start' }, '01  /  CUMBRE', 'm', 'Arequipa, Perú', 5822),
        words('cut', 'Corte', 9400, 13000, { x: 1330, y: 70, width: 560, height: 260, align: 'start' }, '02  /  ESTRUCTURA', 'Por dentro', 'Corte transversal'),
        words('night', 'Erupción', 16200, 21000, { x: 90, y: 60, width: 1100, height: 240, align: 'start' }, '03  /  SIMULACIÓN', 'Erupción', 'Lava y ceniza'),
        {
          id: 'tremor', name: 'Temblor', component: 'seismograph', x: 90, y: 850, width: 1740, height: 170, start: 15600, end: 21600, props: { label: 'Temblor simulado', magnitude: 3.2 },
          motions: [{ duration: 700, ease: 'outExpo', properties: { y: [260, 0] } }, { at: 'end', duration: 450, ease: 'inQuart', properties: { y: [0, 260] } }],
        },
      ],
    },
    {
      get audio() { return (score ??= soundtrack()).quake },
      id: 'quake', name: 'Sismo', start: { signal: 'quake' }, duration: 6600, overlap: 'replace',
      layers: [{
        id: 'quake', name: 'Sismógrafo', component: 'seismograph', x: 0, y: 820, width: 1920, height: 260, props: { banner: true, label: { $from: 'label', default: 'Sismo' }, magnitude: { $from: 'magnitude', default: 5 } },
        motions: [{ duration: 600, ease: 'outExpo', properties: { y: [300, 0] } }, { at: 'end', duration: 450, ease: 'inQuart', properties: { y: [0, 300] } }],
      }],
    },
  ],
  sequence: { scenes: ['volcano'], loop: true },
} satisfies StageDocument

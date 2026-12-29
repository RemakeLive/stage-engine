import type { StageDocument } from '../../src/index.ts'
import source from './Bridge.vue?raw'

export default {
  version: 1, name: 'Dos orillas', width: 1080, height: 1920,
  components: { Bridge: { source, controls: {
    scarf: { type: 'color', object: 'sol', label: 'Bufanda', default: '#ff4966' },
    armor: { type: 'color', object: 'bit', label: 'Armadura', default: '#3be2cd' },
    planks: { type: 'color', object: 'bridge', label: 'Tablones', default: '#ffba60' },
    captions: { type: 'boolean', label: 'Subtítulos', default: true },
  } } },
  scenes: [{
    id: 'crossing', name: 'El encuentro', duration: 10000, loop: true,
    layers: [{
      id: 'islands', name: 'Dos orillas', component: 'Bridge',
      props: { opening: '¿Cómo cruzamos?', answer: '¡Pisa tu botón!', ending: 'Juntos llegamos más lejos.' },
      motions: [
        { channel: 'jump', target: 'sol', name: 'Sol · salto', delay: 1700, duration: 800, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'hop', target: 'bit', name: 'Bit · salto', delay: 2900, duration: 800, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'build', target: 'bridge', name: 'Desplegar puente', delay: 3750, duration: 1450, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'meet', target: 'bridge', name: 'Cruzar juntos', delay: 5400, duration: 1800, ease: 'inOutQuad', properties: { progress: [0, 1] } },
      ],
    }],
  }],
  sequence: { scenes: ['crossing'], loop: true },
} satisfies StageDocument

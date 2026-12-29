import type { StageDocument } from '../../src/index.ts'
import source from './Motor.vue?raw'

const objects = {
  core: 'Núcleo', flange: 'Brida', wheel: 'Rueda', race: 'Rodamiento', drum: 'Estátor',
  escapement: 'Escape', spring: 'Resorte', boss: 'Leva', hub: 'Placas', rotor: 'Rotor',
  lens: 'Lente', bezel: 'Aro', shell: 'Carcasa', collar: 'Collar', vents: 'Aletas',
}

const cartridges = ['core', 'flange', 'wheel', 'race', 'drum', 'escapement', 'spring', 'boss', 'hub', 'rotor', 'lens', 'bezel']
const bands = (middle: number) => Array.from({ length: 9 }, (_, i) => Math.floor(i / 3) === middle ? 'collar' : 'shell')

export default {
  version: 1,
  name: 'Engine build',
  width: 978, height: 557,
  background: 'linear-gradient(#3d91ff00, #3d91ff7d), repeating-linear-gradient(to bottom, #3d91ff 0 7px, #7eafff 7px 8px, #3d91ff 8px 32px)',
  components: { Motor: { source, controls: {
    ...Object.fromEntries(Object.entries(objects).map(([object, group]) => [object + 'Offset', {
      type: 'number' as const, label: 'Desplazamiento axial', group, object, default: 0, min: -2, max: 2, step: 0.05,
    }])),
    camera: { type: 'number', label: 'Giro de cámara', group: 'Cámara', default: 0, min: -180, max: 180, step: 1, unit: '°' },
    spacing: { type: 'number', label: 'Separación', group: 'Montaje', default: 1, min: 0.5, max: 2, step: 0.05, unit: '×' },
    shellTint: { type: 'color', label: 'Tinte de la carcasa', group: 'Montaje', default: '#ffffff' },
  } } },
  scenes: [{
    id: 'engine', name: 'Engine build', duration: 5400, loop: true,
    layers: [{
      id: 'motor', name: 'Motor', component: 'Motor',
      // Keep the 978 × 556 canvas centred and its original proportions in tall formats.
      layouts: {
        '1080x1920': { y: 653, height: 614 },
        '1080x1350': { y: 368, height: 614 },
        '1080x1080': { y: 233, height: 614 },
      },
      markers: { assembly: 1000, teardown: { after: 'assembly', offset: 1700 } },
      motions: [
        { channel: 'cameraPan', name: 'Camera pan', duration: 5400, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'modulesIn', name: 'Modules in', target: 'core', elements: 12, members: cartridges, spread: 1870, duration: 800, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'shellIn', name: 'Casing in', target: 'shell', marker: 'assembly', elements: 9, members: bands(1), spread: 1020, duration: 700, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'ventsIn', name: 'Vents in', target: 'vents', marker: 'assembly', delay: 200, elements: 30, spread: 870, duration: 600, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'shellOut', name: 'Casing out', target: 'shell', marker: 'teardown', elements: 9, members: bands(2), spread: 1020, duration: 700, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'ventsOut', name: 'Vents out', target: 'vents', marker: 'teardown', delay: 100, elements: 30, spread: 870, duration: 500, ease: 'linear', properties: { progress: [0, 1] } },
        { channel: 'modulesOut', name: 'Modules out', target: 'core', marker: 'teardown', elements: 12, members: cartridges, spread: 1870, duration: 800, ease: 'linear', properties: { progress: [0, 1] } },
      ],
    }],
  }],
  sequence: { scenes: ['engine'], loop: true },
} satisfies StageDocument

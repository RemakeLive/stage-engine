import type { StageDocument } from '../../src/index.ts'
import source from './Motor.vue?raw'

export default {
  version: 1,
  name: 'Engine build',
  width: 978, height: 557,
  background: 'linear-gradient(#3d91ff00, #3d91ff7d), repeating-linear-gradient(to bottom, #3d91ff 0 7px, #7eafff 7px 8px, #3d91ff 8px 32px)',
  components: { Motor: { source, controls: {
    camera: { type: 'number', label: 'Giro de cámara', group: 'Cámara', default: 0, min: -180, max: 180, step: 1, unit: '°' },
    spacing: { type: 'number', label: 'Separación', group: 'Montaje', default: 1, min: 0.5, max: 2, step: 0.05, unit: '×' },
    shellTint: { type: 'color', label: 'Tinte de la carcasa', group: 'Montaje', default: '#ffffff' },
  } } },
  scenes: [{
    id: 'engine', name: 'Engine build', duration: 5400, loop: true,
    layers: [{ id: 'motor', name: 'Motor', component: 'Motor' }],
  }],
  sequence: { scenes: ['engine'], loop: true },
} satisfies StageDocument

import type { StageDocument } from '../../src/index.ts'
import bodoni from '@fontsource/bodoni-moda/files/bodoni-moda-latin-500-italic.woff2?inline'
import manrope from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?inline'
import bodoniLicense from '@fontsource/bodoni-moda/LICENSE?raw'
import manropeLicense from '@fontsource-variable/manrope/LICENSE?raw'
import stageLicense from '../../LICENSE?raw'
import vueLicense from '../../node_modules/vue/LICENSE?raw'
import landscape from './Yoru.vue?raw'
import petals from './Petals.vue?raw'
import lettering from './Lettering.vue?raw'

// Keep the notices with the bundled player and fonts in the offline export.
const styles = `/* Stage Engine
${stageLicense} */
/* Vue
${vueLicense} */
/* ${bodoniLicense} */
@font-face{font-family:Bodoni;font-style:italic;font-weight:500;src:url("${bodoni}") format("woff2")}
/* ${manropeLicense} */
@font-face{font-family:Manrope;font-weight:200 800;src:url("${manrope}") format("woff2")}`

const yoru = {
  version: 1, name: 'Yoru · A Night in Bloom', width: 1920, height: 1080, background: '#0a1329', styles,
  components: { Yoru: { source: landscape }, Petals: { source: petals }, Lettering: { source: lettering } },
  scenes: [{
    id: 'main', name: 'Lantern festival', duration: 17000, loop: true,
    layers: [
      { id: 'landscape', name: 'Lake & shrine', component: 'Yoru' },
      { id: 'petals', name: 'Cherry petals', component: 'Petals', start: 3520, end: 15690 },
      {
        id: 'poster', name: 'Yoru · Title', component: 'Lettering', start: 11660, end: 15660,
        motions: [{ at: 'end', duration: 840, ease: 'inQuart', properties: { opacity: [1, 0], y: [0, -85] } }],
      },
    ],
  }],
  sequence: { scenes: ['main'], loop: true },
} satisfies StageDocument

export default yoru

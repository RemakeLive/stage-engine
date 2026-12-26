import type { StageDocument } from '../../src/index.ts'
import { archivo } from '../blocks/index.ts'
import dial from './Dial.vue?raw'
import program from './Program.vue?raw'
import sheet from './Sheet.vue?raw'
import station from './Station.vue?raw'
import tuner from './Tuner.vue?raw'

const frequency = 98.7
const ink = '#131629'
const red = '#ff4620'
const paper = '#fff2d6'
// The dial closes on its hub. The next scene opens from that same point.
const iris = { duration: 750, ease: 'inOutCubic', properties: { clipPath: ['circle(144px at 1637px 540px)', 'circle(1750px at 1637px 540px)'] } }

/** A ten second station ident: three chapters on one timeline. */
const document: StageDocument = {
  version: 1, name: 'Onda Corta', width: 1920, height: 1080, background: paper, styles: archivo,
  components: { station: { source: station }, dial: { source: dial }, sheet: { source: sheet }, program: { source: program }, tuner: { source: tuner } },
  scenes: [
    {
      id: 'name', name: 'Nombre', duration: 3400,
      layers: [
        {
          id: 'dial', name: 'Dial', component: 'dial', x: 962, y: -135, width: 1350, height: 1350, props: { ink, accent: red, paper },
          motions: [
            { target: 'ring', duration: 1300, spread: 350, ease: 'inOutCubic', properties: { draw: [.66, 1] } },
            { target: 'tick', delay: 250, duration: 260, spread: 800, ease: 'outCubic', properties: { opacity: [0, 1] } },
            { target: 'needle', delay: 700, duration: 700, ease: 'outBack', properties: { scaleY: [0, 1] } },
            { target: 'hub', delay: 550, duration: 900, ease: 'spring(0.5)', properties: { scale: [.65, 1] } },
            { at: 'end', duration: 450, ease: 'inOutCubic', properties: { clipPath: ['circle(675px)', 'circle(144px)'] } },
          ],
        },
        {
          id: 'title', name: 'Título', component: 'station', x: 85, width: 840, height: 1080, props: { lines: ['Onda', 'Corta'], ink, accent: red, size: 353, frequency },
          motions: [
            { target: 'line', duration: 1100, spread: 180, ease: 'outExpo', properties: { 'font-stretch': ['62%', '79%'] } },
            { target: 'bar', duration: 280, spread: 180, alternate: true, repeat: 8, properties: { scaleY: [.3, 1] } },
            { at: 'end', duration: 450, ease: 'inOutCubic', properties: { x: [0, -960] } },
          ],
        },
      ],
    },
    {
      id: 'program', name: 'Programa', duration: 3300,
      layers: [
        { id: 'ink', name: 'Fondo azul', component: 'sheet', props: { color: ink }, motions: [iris] },
        {
          id: 'program', name: 'Horario', component: 'program', props: { ink: paper, accent: red, rows: [['07:00', 'Noticias del puerto'], ['12:30', 'Cumbia y charla'], ['21:00', 'Discos enteros']] },
          motions: [
            { target: 'hour', delay: 450, duration: 800, spread: 420, ease: 'outExpo', properties: { y: [280, 0] } },
            { target: 'show', delay: 600, duration: 800, spread: 420, ease: 'outExpo', properties: { y: [130, 0] } },
            { target: 'hour', at: 'end', duration: 380, spread: 120, ease: 'inQuart', properties: { y: [0, -280] } },
            { target: 'show', at: 'end', duration: 380, spread: 120, ease: 'inQuart', properties: { y: [0, -130] } },
          ],
        },
      ],
    },
    {
      id: 'tuner', name: 'Frecuencia', duration: 4200,
      layers: [
        { id: 'ink', name: 'Fondo azul', component: 'sheet', props: { color: ink }, end: 1000 },
        { id: 'red', name: 'Fondo rojo', component: 'sheet', props: { color: red }, motions: [{ duration: 700, ease: 'inOutQuart', properties: { clipPath: ['inset(0% 0% 0% 100%)', 'inset(0% 0% 0% 0%)'] } }, { at: 'end', duration: 600, ease: 'inOutQuart', properties: { clipPath: ['inset(0% 0% 0% 0%)', 'inset(0% 0% 100% 0%)'] } }] },
        {
          id: 'tuner', name: 'Sintonizador', component: 'tuner', props: { from: 88, to: frequency, ink, accent: paper },
          motions: [
            { target: 'number', delay: 250, duration: 700, ease: 'outExpo', properties: { y: [500, 0] } },
            { target: 'scale', delay: 300, duration: 700, ease: 'outExpo', properties: { y: [400, 0] } },
            { target: 'needle', delay: 600, duration: 500, ease: 'outBack', properties: { scaleY: [0, 1] } },
            { target: 'name', delay: 2500, duration: 600, ease: 'outExpo', properties: { x: [700, 0] } },
            { at: 'end', duration: 420, ease: 'inQuart', properties: { y: [0, -1100] } },
          ],
        },
      ],
    },
  ],
  sequence: { scenes: ['name', 'program', 'tuner'], loop: true },
}
export default document

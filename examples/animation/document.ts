import type { StageDocument } from '../../src/index.ts'
import { archivo, blocks } from '../blocks/index.ts'
import dial from './Dial.vue?raw'
import program from './Program.vue?raw'
import sheet from './Sheet.vue?raw'
import tuner from './Tuner.vue?raw'

const sun = '#ffbf1f'
const ink = '#14215a'
const red = '#e2331d'
const paper = '#fff8e6'
const iris = { duration: 900, ease: 'inOutQuart', properties: { clipPath: ['circle(0% at 76% 50%)', 'circle(125% at 76% 50%)'] } }

/** A ten second station ident: three chapters on one timeline. */
const document: StageDocument = {
  version: 1, name: 'Onda Corta', width: 1920, height: 1080, background: sun, styles: archivo,
  components: { headline: { source: blocks.headline.source }, dial: { source: dial }, sheet: { source: sheet }, program: { source: program }, tuner: { source: tuner } },
  scenes: [
    {
      id: 'name', name: 'Nombre', duration: 3400,
      layers: [
        {
          id: 'dial', name: 'Dial', component: 'dial', x: 900, y: -20, width: 1120, height: 1120, props: { ink, accent: red },
          motions: [
            { target: 'ring', duration: 1300, spread: 350, ease: 'inOutCubic', properties: { draw: [0, 1] } },
            { target: 'tick', delay: 250, duration: 260, spread: 800, ease: 'outCubic', properties: { opacity: [0, 1] } },
            { target: 'needle', delay: 700, duration: 700, ease: 'outBack', properties: { scaleY: [0, 1] } },
            { target: 'hub', delay: 550, duration: 900, ease: 'spring(0.5)', properties: { scale: [0, 1] } },
          ],
        },
        {
          id: 'title', name: 'Título', component: 'headline', x: 90, width: 1100, align: 'center', props: { lines: ['Onda', 'Corta'], ink, size: 310 },
          motions: [{ target: 'line', delay: 350, duration: 1100, spread: 180, ease: 'outExpo', properties: { y: [340, 0], 'font-stretch': ['62%', '100%'] } }],
        },
      ],
    },
    {
      id: 'program', name: 'Programa', duration: 3300,
      layers: [
        { id: 'ink', name: 'Fondo azul', component: 'sheet', props: { color: ink }, motions: [iris] },
        {
          id: 'program', name: 'Horario', component: 'program', props: { ink: paper, accent: sun, rows: [['07:00', 'Noticias del puerto'], ['12:30', 'Cumbia y charla'], ['21:00', 'Discos enteros']] },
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
          id: 'tuner', name: 'Sintonizador', component: 'tuner', props: { from: 88, to: 98.7, ink: paper, accent: sun },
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

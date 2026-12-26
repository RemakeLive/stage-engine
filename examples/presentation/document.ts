import { enter, type Motion, type StageDocument } from '../../src/index.ts'
import { archivo, blocks } from '../blocks/index.ts'
import compare from './Compare.vue?raw'
import cover from './Cover.vue?raw'
import route from './Route.vue?raw'

const line = '#1547e0'
const ink = '#0e1729'
const title: Motion[] = [enter('rise', { target: 'title', strength: 1.5 })]
const grow = (target: string, at: number): Motion => ({ target, at, duration: 800, ease: 'outExpo', properties: { scaleX: [0, 1] } })

export default {
  version: 1, name: 'Línea 4', width: 1920, height: 1080, background: '#ffffff', styles: archivo,
  components: { cover: { source: cover }, compare: { source: compare }, route: { source: route }, chart: { source: blocks.chart.source } },
  scenes: [
    {
      id: 'cover', name: 'Portada',
      layers: [{
        id: 'cover', name: 'Portada', component: 'cover', props: { number: '4', title: 'La línea que cruza el río', subtitle: 'Propuesta de trazado, con datos de ejemplo', line, ink },
        motions: [
          { target: 'route', duration: 1500, ease: 'inOutQuart', properties: { draw: [0, 1] } },
          { target: 'stop', delay: 1000, duration: 900, ease: 'spring(0.45)', properties: { scale: [0, 1] } },
          { ...title[0]!, delay: 200 }, enter('rise', { target: 'subtitle', delay: 1300 }),
        ],
      }],
    },
    {
      id: 'time', name: 'Tiempo de viaje',
      layers: [{
        id: 'compare', name: 'Comparación', component: 'compare',
        props: { title: 'Cruzar la ciudad pasa de 52 a 19 minutos', rows: [{ name: 'Autobús, hoy', minutes: 52 }, { name: 'Línea 4', minutes: 19 }], line, ink },
        motions: [...title, { ...grow('bar-1', 0), at: 'start', delay: 300 }, enter('left', { target: 'row-1', delay: 300 }), grow('bar-2', 1), enter('left', { target: 'row-2', at: 1, delay: 150 })],
      }],
    },
    {
      id: 'route', name: 'Trazado',
      layers: [{
        id: 'route', name: 'Estaciones', component: 'route',
        props: { title: 'Cuatro estaciones, abiertas por etapas', stops: [{ name: 'Mercado', note: 'Conecta con la línea 1' }, { name: 'Ribera', note: 'Túnel bajo el río' }, { name: 'Hospital', note: 'Acceso directo a urgencias' }, { name: 'Campus', note: 'Fin de línea' }], line, ink },
        motions: [...title, ...[1, 2, 3, 4].flatMap((at): Motion[] => [
          { ...grow(`track-${at}`, at), duration: 600 },
          { target: `stop-${at}`, at, delay: 220, duration: 700, ease: 'spring(0.5)', properties: { scale: [0, 1] } },
          enter('rise', { target: `text-${at}`, at, delay: 280 }),
        ])],
      }],
    },
    {
      id: 'riders', name: 'Pasajeros',
      layers: [{
        id: 'chart', name: 'Gráfico', component: 'chart', x: 110, y: 100, width: 1700, height: 880,
        props: { title: 'Miles de viajes diarios previstos', unit: '', bars: [{ label: '2027', value: 38 }, { label: '2028', value: 71 }, { label: '2029', value: 96 }, { label: '2030', value: 124 }], ink, accent: line, muted: '#a9b4c4' },
        motions: [...title, { target: 'bar', delay: 250, duration: 1000, spread: 420, ease: 'outExpo', properties: { scaleY: [0, 1] } }, enter('rise', { target: 'value', delay: 550, spread: 420, strength: 0.6 })],
      }],
    },
  ],
  sequence: { scenes: ['cover', 'time', 'route', 'riders'] },
} satisfies StageDocument

import vinyl from './Vinyl.vue?raw'
import pulse from './Pulse.vue?raw'
import font from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?inline'
import { enter, exit, type Json, type Layer, type Motion } from '../../src/index.ts'
import { blockNames, catalog, type BlockName } from './catalog.ts'
import alert from './Alert.vue?raw'
import backdrop from './Backdrop.vue?raw'
import chart from './Chart.vue?raw'
import chat from './Chat.vue?raw'
import countdown from './Countdown.vue?raw'
import gift from './Gift.vue?raw'
import goal from './Goal.vue?raw'
import headline from './Headline.vue?raw'
import lowerThird from './LowerThird.vue?raw'
import ranking from './Ranking.vue?raw'
import score from './Score.vue?raw'
import stinger from './Stinger.vue?raw'
import ticker from './Ticker.vue?raw'

/** Archivo, SIL Open Font License 1.1. Embedded, so that a document needs no network. */
export const archivo = `@font-face{font-family:Archivo;font-weight:100 900;font-stretch:62% 125%;src:url("${font}") format("woff2")}`

export interface Block {
  title: string
  source: string
  styles: string
  layer: Omit<Layer, 'id' | 'component'> & { x: number; y: number; width: number; height: number }
  /** Signal that opens it, with example data. */
  signal?: { name: string; data: Record<string, Json> }
}

const colors = { accent: '#e8371f', ink: '#101b3b', paper: '#ffffff' }
const wipe = (target: string, delay = 0, duration = 600): Motion => ({ target, delay, duration, ease: 'outExpo', properties: { clipPath: ['inset(0% 100% 0% 0%)', 'inset(0% 0% 0% 0%)'] } })
const unwipe: Motion = { at: 'end', duration: 380, ease: 'inQuart', properties: { clipPath: ['inset(0% 0% 0% 0%)', 'inset(0% 100% 0% 0%)'] } }
const lines = (delay: number, target = 'line'): Motion => ({ target, delay, duration: 650, spread: 90, ease: 'outExpo', properties: { y: [70, 0], opacity: [0, 1] } })

const designs = {
  alert: {
    source: alert,
    layer: {
      x: 80, y: 820, width: 860, height: 168, props: { label: 'Nuevo seguidor', name: 'Valeria Quispe', ...colors },
      motions: [
        { target: 'badge', duration: 520, ease: 'outBack', properties: { scale: [0, 1] } },
        { target: 'icon', delay: 260, duration: 800, ease: 'spring(0.6)', properties: { scale: [0.2, 1], rotate: [-30, 0] } },
        wipe('panel', 240), lines(380), unwipe,
      ],
    },
  },
  gift: {
    source: gift,
    layer: {
      x: 520, y: 620, width: 880, height: 270, props: { name: 'Mateo Ríos', gift: 'Rosas', count: 12, ...colors, accent: '#e0861a' },
      motions: [
        { target: 'burst', duration: 900, ease: 'spring(0.45)', properties: { scale: [0, 1], rotate: [-160, 0] } },
        { target: 'count', delay: 250, duration: 700, ease: 'spring(0.7)', properties: { scale: [2.4, 1], opacity: [0, 1] } },
        wipe('panel', 300), lines(460), exit('zoom'),
      ],
    },
  },
  chat: {
    source: chat,
    layer: {
      x: 1080, y: 560, width: 760, height: 260, justify: 'start', align: 'end', props: { name: 'Inés', text: '¿Ese pase fue con la izquierda?', ...colors },
      motions: [
        { target: 'bubble', duration: 620, ease: 'spring(0.3)', properties: { scale: [0.5, 1], y: [80, 0], opacity: [0, 1] } },
        { target: 'name', delay: 180, duration: 420, ease: 'outBack', properties: { y: [40, 0], opacity: [0, 1] } },
        { target: 'word', delay: 260, duration: 320, spread: 450, ease: 'outCubic', properties: { y: [18, 0], opacity: [0, 1] } },
        exit('drop', { strength: -1 }),
      ],
    },
  },
  lowerThird: {
    source: lowerThird,
    layer: {
      x: 100, y: 760, width: 1100, height: 210, props: { name: 'Lucía Barrantes', role: 'Comentarista', ...colors },
      motions: [
        wipe('name', 0, 750), wipe('role', 260, 650),
        { target: 'text', delay: 180, duration: 800, spread: 220, ease: 'outExpo', properties: { y: [90, 0] } }, unwipe,
      ],
    },
  },
  goal: {
    source: goal,
    layer: { x: 1280, y: 60, width: 560, height: 132, props: { label: 'Suscripciones', value: 684, goal: 1000, ...colors }, motions: [enter('drop', { strength: 2 }), exit('drop', { strength: 2 })] },
  },
  score: {
    source: score,
    layer: { x: 80, y: 60, width: 700, height: 88, justify: 'start', props: { home: 'SUR', away: 'PTO', points: [2, 1], minute: 63, ...colors }, motions: [wipe('root', 0, 800), unwipe] },
  },
  countdown: {
    source: countdown,
    layer: {
      x: 460, y: 240, width: 1000, height: 600, props: { title: 'Empezamos en', seconds: 150, ...colors },
      motions: [{ duration: 700, ease: 'inOutQuart', properties: { clipPath: ['inset(50% 0% 50% 0%)', 'inset(0% 0% 0% 0%)'] } }, lines(300, 'title'), { target: 'digits', delay: 350, duration: 900, ease: 'outExpo', properties: { scaleY: [0.2, 1], opacity: [0, 1] } }, exit('fade')],
    },
  },
  headline: {
    source: headline,
    layer: {
      x: 100, y: 300, width: 1720, height: 480, align: 'center', props: { lines: ['Todo empieza', 'esta noche'], ink: '#ffffff', size: 210 },
      motions: [
        { target: 'line', duration: 1000, spread: 160, ease: 'outExpo', properties: { y: [260, 0], 'font-stretch': ['62%', '112%'] } },
        { target: 'line', at: 'end', duration: 450, spread: 80, ease: 'inQuart', properties: { y: [0, -260] } },
      ],
    },
  },
  ticker: {
    source: ticker,
    layer: { x: 0, y: 1000, width: 1920, height: 80, props: { label: 'Ahora', items: ['Segundo tiempo en juego', 'Sur no pierde en casa desde marzo', 'El domingo, final femenina a las 16:00'], ...colors }, motions: [enter('rise', { strength: 2 }), exit('rise', { strength: 2 })] },
  },
  ranking: {
    source: ranking,
    layer: {
      x: 1300, y: 280, width: 540, height: 420, align: 'start', props: { title: 'Quienes más apoyan', rows: [{ name: 'Mateo Ríos', value: 5200 }, { name: 'Inés Prado', value: 3480 }, { name: 'Tomás Vega', value: 1950 }, { name: 'Abril Soto', value: 1210 }], ...colors },
      motions: [wipe('title'), { target: 'row', delay: 150, duration: 600, spread: 300, ease: 'outExpo', properties: { x: [120, 0], opacity: [0, 1] } }, exit('right', { strength: 2 })],
    },
  },
  chart: {
    source: chart,
    layer: {
      x: 360, y: 200, width: 1200, height: 680, props: { title: 'Espectadores por jornada', unit: ' k', bars: [{ label: 'Jornada 1', value: 14 }, { label: 'Jornada 2', value: 19 }, { label: 'Jornada 3', value: 17 }, { label: 'Jornada 4', value: 31 }], ink: '#ffffff', accent: '#e8371f', muted: '#6c7aa8' },
      motions: [lines(0, 'title'), { target: 'bar', delay: 200, duration: 900, spread: 360, ease: 'outExpo', properties: { scaleY: [0, 1] } }, enter('rise', { target: 'value', delay: 500, spread: 360, strength: 0.6 }), exit('fade')],
    },
  },
  stinger: {
    source: stinger,
    layer: {
      x: 0, y: 0, width: 1920, height: 1080, props: { text: 'GOL', detail: 'Camila Duarte, 64′', ...colors },
      motions: [
        { target: 'band', duration: 700, spread: 260, ease: 'inOutQuart', properties: { y: [1400, 0], skewX: [-14, -8] } },
        { target: 'letter', delay: 520, duration: 900, spread: 200, ease: 'outExpo', properties: { y: [900, 0], scaleY: [1.8, 1] } },
        { target: 'letter', delay: 1500, duration: 900, spread: 260, repeat: 'infinite', ease: 'inOutSine', properties: { scaleY: [1, 1.12, 1] } },
        lines(1000, 'detail'),
        { target: 'letter', at: 'end', duration: 380, spread: 100, ease: 'inQuart', properties: { y: [0, -1100] } },
        { target: 'detail', at: 'end', duration: 250, properties: { opacity: [1, 0] } },
        { target: 'band', at: 'end', delay: 120, duration: 480, spread: 200, ease: 'inQuart', properties: { y: [0, -1500], skewX: [-8, -14] } },
      ],
    },
  },
  vinyl: { source: vinyl, layer: { x: 520, y: 100, width: 880, height: 880, props: { label: 'ÓRBITA', accent: '#dfff56', ink: '#131022', rpm: 33 } } },
  pulse: { source: pulse, layer: { x: 560, y: 440, width: 800, height: 200, props: { bpm: 120, color: '#dfff56' } } },
  backdrop: {
    source: backdrop,
    layer: { x: 0, y: 0, width: 1920, height: 1080, props: { from: '#101b3b', to: '#17285a' }, motions: [enter('fade')] },
  },
} satisfies Record<BlockName, Pick<Block, 'source' | 'layer'>>

export const blocks = Object.fromEntries(blockNames.map(name => [name, { ...catalog[name], ...designs[name], styles: archivo }])) as Record<string, unknown> as Record<BlockName, Block>
export type { BlockName }

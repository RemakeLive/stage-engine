import type { Json } from '../../src/index.ts'

/** Names of the blocks and the signals that open them. Without sources, so that Node can read it. */
export const catalog = {
  alert: { title: 'Aviso', signal: { name: 'follow', data: { name: 'Valeria Quispe' } } },
  gift: { title: 'Regalo', signal: { name: 'gift', data: { name: 'Mateo Ríos', gift: 'Rosas', count: 12 } } },
  chat: { title: 'Comentario', signal: { name: 'chat', data: { name: 'Inés', text: '¿Ese pase fue con la izquierda?' } } },
  stinger: { title: 'Transición', signal: { name: 'goal', data: { text: 'GOL', detail: 'Camila Duarte, 64′' } } },
  lowerThird: { title: 'Rótulo' },
  headline: { title: 'Titular' },
  score: { title: 'Marcador' },
  goal: { title: 'Meta' },
  ticker: { title: 'Cinta' },
  ranking: { title: 'Clasificación' },
  chart: { title: 'Gráfico' },
  countdown: { title: 'Cuenta atrás' },
  vinyl: { title: 'Vinilo' },
  pulse: { title: 'Pulso BPM' },
  backdrop: { title: 'Fondo' },
} satisfies Record<string, { title: string; signal?: { name: string; data: Record<string, Json> } }>

export type BlockName = keyof typeof catalog
export const blockNames = Object.keys(catalog) as BlockName[]

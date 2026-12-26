import type { Json, Layer, Scene, StageDocument } from '../../src/index.ts'
import { archivo, blocks, type BlockName } from '../blocks/index.ts'

export const samples: Array<{ signal: string; data: Json }> = [
  { signal: 'goal', data: { text: 'GOL', detail: 'Camila Duarte, 64′' } },
  { signal: 'follow', data: { name: 'Valeria Quispe' } },
  { signal: 'gift', data: { name: 'Mateo Ríos', gift: 'Rosas', count: 12 } },
  { signal: 'chat', data: { name: 'Inés', text: '¿Ese pase fue con la izquierda?' } },
]

const layer = (name: BlockName, changes: Partial<Layer> = {}): Layer => {
  const { layer, title } = blocks[name]
  return { id: name, component: name, name: title, ...layer, ...changes }
}

/** An alert whose text comes from the data of its signal. */
const alert = (name: BlockName, duration: number, changes: Partial<Layer> = {}): Scene => {
  const { signal, layer: base, title } = blocks[name]
  const linked = Object.fromEntries(Object.entries(signal!.data).map(([key, value]) => [key, { $from: key, default: value }]))
  return { id: name, name: title, start: { signal: signal!.name }, duration, overlap: 'queue', layers: [layer(name, { ...changes, props: { ...base.props, ...linked } })] }
}
const used: BlockName[] = ['score', 'goal', 'ticker', 'stinger', 'alert', 'gift', 'chat']

export default {
  version: 1, name: 'Tribuna Sur', width: 1920, height: 1080, styles: archivo,
  components: Object.fromEntries(used.map(name => [name, { source: blocks[name].source }])),
  scenes: [
    { id: 'live', name: 'En directo', start: 'load', duration: null, layers: [layer('score'), layer('goal'), layer('ticker')] },
    alert('alert', 5000, { y: 790 }), alert('gift', 5000), alert('chat', 6000, { y: 700 }), alert('stinger', 4200),
  ],
} satisfies StageDocument

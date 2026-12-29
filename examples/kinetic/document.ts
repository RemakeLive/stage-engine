import type { Layer, StageDocument } from '../../src/index.ts'
import drawing from './Drawing.vue?raw'
import part from './Part.vue?raw'

// Each part translates independently. Its inner wheel has its own rotation track.
const layers: Layer[] = ['cover', 'drive', 'bearing', 'housing'].map((id, index): Layer => {
  const distance = index - 1.5
  const travel = (amount: number) => [0, { value: amount, offset: .34 }, { value: amount, offset: .66 }, 0]
  return {
    id, component: 'Part', name: ['Front plate', 'Drive gear', 'Ball bearing', 'Rear housing'][index],
    x: 680 + distance * 104, y: 260 - distance * 36, width: 560, height: 560, props: { part: id },
    motions: [
      { duration: 7000, delay: 180 * index, ease: 'inOutCubic', properties: { x: travel(distance * 294), y: travel(distance * -102) } },
      { target: 'wheel', duration: 8000, ease: 'inOutSine', properties: { rotate: [0, index === 1 ? -720 : 360] } },
    ],
  }
})

export default {
  version: 1, name: 'Rotor 04', width: 1920, height: 1080, background: '#3d91ff',
  components: { Drawing: { source: drawing }, Part: { source: part } },
  scenes: [{ id: 'assembly', name: 'Exploded view', duration: 8000, layers: [
    { id: 'plan', name: 'Blueprint', component: 'Drawing' }, ...layers.reverse(),
  ] }],
  sequence: { scenes: ['assembly'], loop: true },
} satisfies StageDocument

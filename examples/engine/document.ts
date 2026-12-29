import type { Layer, Scene, StageDocument } from '../../src/index.ts'
import assembly from './Assembly.vue?raw'
import camera from './Camera.vue?raw'
import study from './Study.vue?raw'

const pan = (from: number, to: number) => [from, { offset: .8, value: to }, to]
const group: Layer = {
  id: 'camera', name: 'Scene panning', component: 'Camera',
  props: {
    selector: 'Group.Engine',
    // Imported settings retained for inspection. They do not configure Stage playback.
    reference: { loopDelay: 0, reversed: false, autoplay: true, playbackEase: 'none', frameRate: 240, composition: 'replace' },
    tracks: [{ name: 'Scene panning', color: '#83e752', order: 1 }],
    markers: [{ name: 'Cover', time: 1000, order: 2 }, { name: 'Teardown', time: 2700, order: 5 }],
  },
  motions: [{ target: 'engine', duration: 5400, ease: 'inOutSine', properties: {
    x: pan(-3, 4.81), y: pan(-2, 5.239), z: pan(-10, -21.774), rotateY: pan(12, -41.2), rotateZ: pan(26, 91.6),
  } }],
}

function part(id: string, color: string, order: [number, number], enter: [number, number], leave: [number, number]): Layer {
  const name = id[0]!.toUpperCase() + id.slice(1)
  return {
    id, name, component: 'Assembly',
    props: {
      part: id, selector: 'Engine.' + name,
      tracks: [{ name: name + ' in', color, order: order[0] }, { name: name + ' out', color, order: order[1] }],
    },
    motions: [
      { delay: enter[0], duration: enter[1] - enter[0], ease: 'inOutCubic', properties: { '--assembly-in': [0, 1] } },
      { delay: leave[0], duration: leave[1] - leave[0], ease: 'inOutSine',
        properties: { '--assembly-out': [0, { offset: .75, value: 1 }, 1] } },
    ],
  }
}

const engine: Scene = {
  id: 'engine', name: 'Engine build', duration: 5400,
  layers: [
    group,
    part('vents', '#2edbc0', [4, 8], [1200, 2660], [2800, 4160]),
    part('modules', '#a7e752', [0, 6], [0, 2660], [2700, 5370]),
    part('cover', '#e1df42', [9, 10], [1000, 2500], [2800, 4580]),
    part('casing', '#24e79b', [3, 7], [1000, 2720], [2700, 4410]),
  ],
}
const poses: Record<string, number[]>[] = [
  { y: [0, -120, 0] }, { rotate: [0, 360] }, { rotate: [0, 360] },
  { rotateY: [0, 180, 0] }, { scale: [1, .3, 1] },
]
const studies: Scene[] = ['Easing fins float', 'Draggable handles orbit', 'Timer hands tick', 'Stagger plates wave', 'Timeline blocks pulse'].map((name, index) => ({
  id: 'study-' + index, name, duration: 4000,
  layers: [{
    id: 'array', name, component: 'Study', props: { index },
    motions: [{ target: 'unit', duration: 3000, spread: 1000, ease: index === 2 ? 'steps(12)' : 'inOutSine', properties: poses[index]! }],
  }],
}))

export default {
  version: 1, name: 'Engine build', width: 978, height: 557,
  background: 'linear-gradient(#3d91ff00, #3d91ff7d), repeating-linear-gradient(to bottom, #3d91ff 0 7px, #7eafff 7px 8px, #3d91ff 8px 32px)',
  scenes: [...studies, engine], sequence: { scenes: ['engine', ...studies.map(row => row.id)], loop: true },
  components: { Assembly: { source: assembly }, Camera: { source: camera }, Study: { source: study } },
} satisfies StageDocument

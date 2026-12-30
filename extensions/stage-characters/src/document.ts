import type { Json, StageDocument } from '@remakelive/stage-engine'
import type { Clip } from './rig/clip.ts'
import type { Actor, Shot } from './rig/scene.ts'
import characters from './Characters.vue?raw'

/** A shared keyframed bow. */
const bow: Clip = {
  duration: 2400, loop: true, keys: [
    { at: 0, pose: { joints: { armR: [0, 0, .1], armL: [0, 0, -.1] } } },
    { at: 900, pose: { joints: { torso: [-.75, 0, 0], head: [-.2, 0, 0], legR: [.95, 0, 0], shinR: [-1.45, 0, 0], footR: [.5, 0, 0], legL: [.95, 0, 0], shinL: [-1.45, 0, 0], footL: [.5, 0, 0], armR: [.5, 0, .5], foreR: [1.2, 0, 0], armL: [-.4, 0, -.7] } } },
    { at: 1400, pose: { joints: { torso: [-.75, 0, 0], head: [-.2, 0, 0], legR: [.95, 0, 0], shinR: [-1.45, 0, 0], footR: [.5, 0, 0], legL: [.95, 0, 0], shinL: [-1.45, 0, 0], footL: [.5, 0, 0], armR: [.5, 0, .5], foreR: [1.2, 0, 0], armL: [-.4, 0, -.7] } } },
  ],
}

const actors: Actor[] = [
  {
    id: 'block', look: { kind: 'minecraft' }, clips: { bow },
    cues: [{ play: 'run', at: 0 }, { play: 'idle', at: 1700 }, { play: 'wave', at: 2300 }, { play: 'bow', at: 4200, fade: 300 }, { play: 'punch', at: 6600 }, { play: 'hurt', at: 8400, fade: 60 }, { play: 'cheer', at: 9300 }],
    path: [{ at: 0, x: -10, yaw: 90 }, { at: 1700, x: -2.2, yaw: 90 }, { at: 2200, x: -2.2, yaw: 15 }, { at: 6100, x: -2.2, yaw: 15 }, { at: 6500, x: -1.7, yaw: 90 }, { at: 9200, x: -1.7, yaw: 90 }, { at: 9600, x: -2.4, yaw: 5 }],
  },
  {
    id: 'avatar', look: { kind: 'roblox', rig: 'R15', colors: { skin: '#c98d62', shirt: '#d95f3b', pants: '#2c3e57' } }, clips: { bow },
    cues: [{ play: 'run', at: 0 }, { play: 'flip', at: 800, fade: 120 }, { play: 'idle', at: 2400 }, { play: 'point', at: 2900 }, { play: 'bow', at: 4200, fade: 300 }, { play: 'hurt', at: 6760, fade: 60 }, { play: 'kick', at: 8040, fade: 150 }, { play: 'dance', at: 9300 }],
    path: [{ at: 0, x: 10, yaw: -90 }, { at: 800, x: 8.5, yaw: -90 }, { at: 2400, x: 2.4, yaw: -90 }, { at: 2800, x: 2.4, yaw: -15 }, { at: 6100, x: 2.4, yaw: -15 }, { at: 6500, x: 1.7, yaw: -90 }, { at: 9000, x: 1.7, yaw: -90 }, { at: 9500, x: 2.4, yaw: -5 }],
  },
]
const shots: Shot[] = [{ at: 0, from: [0, 4.8, 25], to: [0, 3, 0] }, { at: 2200, from: [0, 4, 17], to: [0, 2.8, 0] }, { at: 6100, from: [0, 4, 17], to: [0, 2.8, 0] }, { at: 6900, from: [5, 3.4, 15], to: [0, 2.8, 0] }, { at: 9000, from: [5, 3.4, 15], to: [0, 2.8, 0] }, { at: 10200, from: [0, 3.8, 18], to: [0, 2.8, 0] }]

/** The document that shows a cast. The rig editor exports the same shape. */
export function charactersDocument(name: string, duration: number, props: { actors: Actor[]; shots: Shot[]; skeleton?: boolean; environment?: 'village' }): StageDocument {
  return {
    version: 1, name, width: 1920, height: 1080, background: '#cfe0ea',
    components: { Characters: { source: characters } },
    scenes: [{ id: 'main', duration, start: 'load', loop: true, layers: [{ id: 'characters', name: 'Personajes', component: 'Characters', props: props as unknown as Record<string, Json> }] }],
  }
}

export default charactersDocument('Personajes', 12000, { actors, shots })

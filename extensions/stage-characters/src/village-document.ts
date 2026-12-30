import type { Actor, Shot } from './rig/scene.ts'
import type { Clip } from './rig/clip.ts'
import { villageDuration } from './rig/village.ts'
import { charactersDocument } from './document.ts'

const build: Clip = { duration: 950, loop: true, keys: [
  { at: 0, pose: { joints: { torso: [-.22, 0, 0], armR: [1.3, .3, 0], armL: [1.3, -.3, 0], foreR: [.6, 0, 0], foreL: [.6, 0, 0] } } },
  { at: 500, pose: { joints: { torso: [-.45, 0, 0], armR: [.55, 0, 0], armL: [.6, 0, 0], legR: [.5, 0, 0], legL: [.5, 0, 0], shinR: [-.8, 0, 0], shinL: [-.8, 0, 0] } } },
] }
const actors: Actor[] = [
  { id: 'hero', look: { kind: 'minecraft', bend: true }, clips: { build }, cues: [
    { at: 0, play: 'idle' }, { at: 12000, play: 'point' }, { at: 16200, play: 'walk' }, { at: 17700, play: 'build' }, { at: 23400, play: 'climb' }, { at: 27000, play: 'point' }, { at: 28500, play: 'cheer' },
  ], path: [
    { at: 0, x: -2, z: 9, yaw: 0 }, { at: 11000, x: -2, z: 9, yaw: 0 }, { at: 13600, x: -2, z: 9, yaw: 135 },
    { at: 16200, x: -2, z: 9, yaw: 125 }, { at: 17700, x: 3.9, z: 6.7, yaw: 180 }, { at: 23400, x: 3.9, z: 6.7, yaw: 180 },
    ...Array.from({length: 6}, (_, i) => ({ at: 23900 + i * 450, x: 3.9, z: 5 - i * 1.7, y: (i + 1) * .76, yaw: 180 })),
    { at: 27000, x: 2, z: -4.2, y: 4.75, yaw: -90 }, { at: 28500, x: 2, z: -4.2, y: 4.75, yaw: 0 },
  ] },
  ...[-5, 0, 5].map((x, i): Actor => ({
    id: 'villager-' + i, look: { kind: 'roblox', rig: i === 1 ? 'R6' : 'R15', colors: { skin: ['#dfb185','#ad7954','#ebc093'][i], shirt: ['#dd9b43','#8b76bf','#53a9b8'][i], pants: '#38485c' } },
    cues: [{ at: 0, play: 'idle' }, { at: 2400, play: 'cheer' }, { at: 7000, play: 'point' }, { at: 10500, play: 'hurt' }, { at: 11500, play: 'idle' }, { at: 28000, play: 'cheer' }],
    path: [{ at: 0, x, z: 1, yaw: 0 }, { at: 9500, x, z: 1, yaw: 145 }, { at: 27500, x, z: 1, yaw: 145 }, { at: 29000, x, z: 1, yaw: 0 }],
  })),
]
const shots: Shot[] = [
  { at: 0, from: [19, 16, 35], to: [0, 2.5, -2] }, { at: 4800, from: [7, 7, 26], to: [0, 3, 3] },
  { at: 9800, from: [9, 5.6, 23], to: [0, 4, -2] }, { at: 11500, from: [4, 5, 23], to: [-2, 3, 4] },
  { at: 16200, from: [-3, 5, 21], to: [-2, 2.6, 8] }, { at: 18000, from: [3, 7, 23], to: [2, 3, 3] },
  { at: 23400, from: [5, 10, 19], to: [2, 3.6, -1] }, { at: 27000, from: [6, 9, 15], to: [1, 6, -4] },
  { at: 30000, from: [7, 10, 24], to: [0, 4, -4] }, { at: 32000, from: [19, 16, 35], to: [0, 2.5, -2] },
]
export function villageDocument() {
  return charactersDocument('El pueblo sin magia', villageDuration, { actors, shots, environment: 'village' })
}

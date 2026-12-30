import type { StageDocument } from '@remakelive/stage-engine'
import { charactersDocument } from './document.ts'
import type { Clip } from './rig/clip.ts'
import type { Actor, SceneObject, Shot } from './rig/scene.ts'

export const cinematicDuration = 40_000

// Caption beats have an empty key where the image should carry the scene.
const captions = [
  { at: 0, text: 'La última señal' }, { at: 3150, text: '' },
  { at: 14500, text: 'La torre se apagó.' }, { at: 16500, text: '' },
  { at: 21900, text: 'No hacía falta magia.' }, { at: 24700, text: '' },
  { at: 34700, text: 'Solo alguien que volviera a encenderla.' }, { at: 38500, text: '' },
]

const channel: Clip = {
  duration: 4700,
  keys: [
    { at: 0, pose: { joints: { armR: [.42, .08, .22], armL: [.42, -.08, -.22], foreR: [.72, 0, 0], foreL: [.72, 0, 0] } } },
    { at: 720, pose: { joints: { armR: [1.18, .27, .27], armL: [1.2, -.27, -.27], foreR: [.63, 0, 0], foreL: [.65, 0, 0], torso: [-.08, .1, 0], head: [.09, -.1, 0] } } },
    { at: 2250, pose: { joints: { armR: [1.92, .12, .34], armL: [1.85, -.12, -.34], foreR: [.44, 0, 0], foreL: [.42, 0, 0], torso: [-.11, -.07, 0], head: [.22, .07, 0] } } },
    { at: 3500, pose: { joints: { armR: [2.23, .06, .42], armL: [2.2, -.06, -.37], foreR: [.32, 0, 0], foreL: [.28, 0, 0], head: [.31, 0, 0] } } },
    { at: 4700, pose: { joints: { armR: [1.58, .09, .28], armL: [1.52, -.09, -.29], foreR: [.7, 0, 0], foreL: [.65, 0, 0], torso: [-.18, .07, 0], head: [.18, -.07, 0] } } },
  ],
}

const inspect: Clip = {
  duration: 2100,
  keys: [
    { at: 0, pose: { joints: { head: [0, -.28, -.15], foreR: [.45, 0, 0] } } },
    { at: 610, pose: { joints: { head: [-.22, .24, -.09], torso: [-.12, .16, 0], armR: [.55, .22, .06], foreR: [1.08, 0, 0], legL: [.13, 0, 0], shinL: [-.29, 0, 0] } } },
    { at: 1450, pose: { joints: { head: [.11, -.19, .12], torso: [-.08, -.09, 0], armR: [.74, .11, .07], foreR: [.84, 0, 0] } } },
    { at: 2100, pose: { joints: { head: [.2, .17, 0], armR: [1.13, .04, .1], foreR: [.2, 0, 0] } } },
  ],
}

const repair: Clip = {
  duration: 4780,
  keys: [
    { at: 0, pose: { joints: { torso: [-.30, 0, 0], head: [-.28, 0, 0], armR: [.83, .19, .1], armL: [.9, -.21, -.11], foreR: [.84, 0, 0], foreL: [.82, 0, 0], legR: [.43, 0, 0], legL: [.40, 0, 0], shinR: [-.78, 0, 0], shinL: [-.74, 0, 0] } } },
    { at: 760, pose: { joints: { torso: [-.29, -.18, .08], head: [-.18, .14, 0], armR: [1.12, .13, .08], armL: [1.08, -.2, -.11], foreR: [.24, 0, 0], foreL: [.59, 0, 0], legR: [.48, 0, 0], legL: [.38, 0, 0], shinR: [-.88, 0, 0], shinL: [-.7, 0, 0] } } },
    { at: 1340, pose: { joints: { torso: [-.20, .16, -.08], head: [-.06, -.13, 0], armR: [1.18, .12, .1], armL: [1.34, -.06, -.13], foreR: [.56, 0, 0], foreL: [.27, 0, 0], legR: [.36, 0, 0], legL: [.45, 0, 0], shinR: [-.69, 0, 0], shinL: [-.81, 0, 0] } } },
    { at: 2460, pose: { joints: { torso: [-.14, 0, 0], head: [.13, 0, 0], armR: [1.38, .2, .08], armL: [1.41, -.2, -.08], foreR: [.31, 0, 0], foreL: [.34, 0, 0], legR: [.11, 0, 0], legL: [.18, 0, 0], shinR: [-.15, 0, 0], shinL: [-.23, 0, 0] } } },
    { at: 3090, pose: { joints: { torso: [-.08, 0, 0], head: [.23, 0, 0], armR: [1.78, .19, .14], armL: [1.74, -.17, -.12], foreR: [.17, 0, 0], foreL: [.2, 0, 0], legL: [.17, 0, 0], shinL: [-.2, 0, 0] } } },
    { at: 4020, pose: { joints: { torso: [.12, 0, 0], head: [.34, 0, 0], armR: [.94, .1, .27], armL: [.94, -.1, -.27], foreR: [.57, 0, 0], foreL: [.5, 0, 0] } } },
    { at: 4780, pose: { joints: { head: [.23, -.21, 0], armR: [.34, 0, .15], armL: [.28, 0, -.13], foreR: [.31, 0, 0], foreL: [.3, 0, 0] } } },
  ],
}

const actors: Actor[] = [
  {
    id: 'runner', look: { kind: 'minecraft', bend: true }, clips: { inspect, repair },
    cues: [
      { at: 0, play: 'walk', speed: .72 }, { at: 3240, play: 'idle', fade: 380 },
      { at: 7620, play: 'point', fade: 300, speed: .75 }, { at: 11350, play: 'hurt', fade: 80 },
      { at: 12300, play: 'idle', fade: 320 }, { at: 15250, play: 'inspect', fade: 280 },
      { at: 18000, play: 'walk', speed: .76, fade: 240 }, { at: 22450, play: 'repair', fade: 230 },
      { at: 27400, play: 'idle', fade: 370 }, { at: 30300, play: 'walk', fade: 260, speed: .56 },
      { at: 32400, play: 'idle', fade: 420 }, { at: 35500, play: 'wave', speed: .7, fade: 330 },
      { at: 37200, play: 'idle', fade: 340 },
    ],
    path: [
      { at: 0, x: -7.3, z: 8.5, yaw: 140 },
      { at: 3240, x: -3.9, z: 4.5, yaw: 140 },
      { at: 4300, x: -3.9, z: 4.5, yaw: 161 },
      { at: 11200, x: -3.9, z: 4.5, yaw: 161 },
      { at: 11620, x: -4.18, z: 5.08, yaw: 157 },
      { at: 14300, x: -4.18, z: 5.08, yaw: 110 },
      { at: 16700, x: -4.18, z: 5.08, yaw: 157 },
      { at: 18000, x: -4.18, z: 5.08, yaw: 154 },
      { at: 20350, x: -1.53, z: .15, yaw: 150 },
      { at: 22450, x: 0, z: -2.98, yaw: 180 },
      { at: 28350, x: 0, z: -2.98, yaw: 180 },
      { at: 29900, x: 0, z: -2.98, yaw: 23 },
      { at: 30300, x: 0, z: -2.98, yaw: 6 },
      { at: 32400, x: .25, z: -.36, yaw: 4 },
    ],
  },
  {
    id: 'keeper', look: { kind: 'roblox', rig: 'R15', shape: 'slender', colors: { skin: '#b97755', shirt: '#787cbb', pants: '#273450' } },
    clips: { channel }, cues: [
      { at: 0, play: 'idle' }, { at: 3900, play: 'channel', fade: 310 },
      { at: 9850, play: 'hurt', fade: 95 }, { at: 10650, play: 'walk', fade: 190 },
      { at: 12400, play: 'idle', fade: 300 }, { at: 17600, play: 'point', fade: 320, speed: .74 },
      { at: 19600, play: 'idle', fade: 270 }, { at: 25500, play: 'channel', fade: 370, speed: .91 },
      { at: 29400, play: 'walk', fade: 450, speed: .6 }, { at: 32000, play: 'cheer', fade: 345, speed: .75 },
      { at: 34200, play: 'idle', fade: 360 },
    ],
    path: [
      { at: 0, x: -4.6, z: -2.2, yaw: 128 },
      { at: 9850, x: -4.6, z: -2.2, yaw: 128 },
      { at: 10650, x: -4.9, z: -1.4, yaw: -26 },
      { at: 12400, x: -6.1, z: 1.5, yaw: -25 },
      { at: 13600, x: -6.1, z: 1.5, yaw: 79 },
      { at: 20700, x: -6.1, z: 1.5, yaw: 79 },
      { at: 24300, x: -6.1, z: 1.5, yaw: 137 },
      { at: 28600, x: -6.1, z: 1.5, yaw: 137 },
      { at: 29400, x: -6.1, z: 1.5, yaw: 84 },
      { at: 31800, x: -3.7, z: 1.12, yaw: 11 },
      { at: 34800, x: -3.7, z: 1.12, yaw: 9 },
    ],
  },
  {
    id: 'engineer', look: { kind: 'roblox', rig: 'R6', colors: { skin: '#d9a271', shirt: '#407e80', pants: '#293942' } },
    clips: { channel }, cues: [
      { at: 0, play: 'idle', speed: .87 }, { at: 4850, play: 'channel', fade: 340, speed: .84 },
      { at: 10350, play: 'hurt', fade: 105 }, { at: 11350, play: 'walk', fade: 230 },
      { at: 13000, play: 'idle', fade: 290 }, { at: 16600, play: 'point', fade: 370 },
      { at: 18900, play: 'idle', fade: 330 }, { at: 26300, play: 'channel', fade: 390, speed: .83 },
      { at: 30400, play: 'walk', fade: 350, speed: .63 }, { at: 32800, play: 'wave', speed: .71, fade: 290 },
      { at: 35400, play: 'idle', fade: 350 },
    ],
    path: [
      { at: 0, x: 4.6, z: -1.9, yaw: -132 },
      { at: 10450, x: 4.6, z: -1.9, yaw: -132 },
      { at: 11350, x: 5, z: -1.25, yaw: 30 },
      { at: 13000, x: 6.35, z: 1.3, yaw: 30 },
      { at: 14600, x: 6.35, z: 1.3, yaw: -85 },
      { at: 21700, x: 6.35, z: 1.3, yaw: -85 },
      { at: 25100, x: 6.35, z: 1.3, yaw: -140 },
      { at: 29800, x: 6.35, z: 1.3, yaw: -140 },
      { at: 30400, x: 6.35, z: 1.3, yaw: -88 },
      { at: 32600, x: 3.93, z: 1.2, yaw: -18 },
      { at: 36500, x: 3.93, z: 1.2, yaw: -8 },
    ],
  },
]

const shots: Shot[] = [
  // Aerial to pedestrian perspective; keep the village and portal in frame.
  { at: 0, from: [17, 16, 34], to: [0, 3.1, -5], fov: 41 },
  { at: 4200, from: [11, 10.6, 28.5], to: [-.8, 3.35, -3], fov: 38 },
  { at: 4250, from: [-7.9, 5, 16.2], to: [-2.5, 3.25, .05], fov: 42, cut: true },
  { at: 7750, from: [-5.1, 4.8, 16], to: [-.7, 3.65, -2.5], fov: 38 },
  // Insert: visual energy in the portal, then the reaction shot as the light collapses.
  { at: 7800, from: [6.6, 6.2, 10.7], to: [0, 4.85, -4.4], fov: 37, cut: true },
  { at: 10650, from: [4.6, 5.9, 9.1], to: [0, 4.95, -4.8], fov: 34 },
  { at: 10700, from: [1, 6.1, 21.7], to: [0, 3.3, -.85], fov: 40, cut: true },
  { at: 14450, from: [-.3, 5.7, 19.4], to: [-1.65, 3.06, .4], fov: 38 },
  { at: 14500, from: [-9.4, 4.3, 11.4], to: [-3.37, 3.05, 3.8], fov: 43, cut: true },
  { at: 17900, from: [-7, 4.2, 11.8], to: [-2.7, 2.9, 3.1], fov: 40 },
  // Traverse the court with the runner; change axis for the repair close-up.
  { at: 17950, from: [6.8, 5.25, 16], to: [-2.2, 3.15, 1.8], fov: 44, cut: true },
  { at: 22350, from: [7.45, 6.1, 11.8], to: [0, 3.28, -1.5], fov: 41 },
  { at: 22400, from: [-5.8, 4.35, .15], to: [0, 3.35, -3.7], fov: 57, cut: true },
  { at: 27350, from: [-5, 6.1, 4.5], to: [0, 4.65, -4.5], fov: 45 },
  // Restoration: the dolly widens into a group portrait, then lifts over the valley.
  { at: 27400, from: [-1.05, 5.4, 17.5], to: [0, 3.8, -3.1], fov: 39, cut: true },
  { at: 33100, from: [2.4, 5.8, 16.4], to: [.1, 3.2, -1.5], fov: 39 },
  { at: 36500, from: [5.35, 8.5, 22.7], to: [0, 3.55, -3.5], fov: 41 },
  { at: 40000, from: [12.9, 14.1, 33.5], to: [0, 3.65, -6.2], fov: 42 },
]

// The control pedestal is authored using the editor's ordinary placeable primitives.
const objects: SceneObject[] = [
  { id: 'control-pedestal', kind: 'box', position: [-.65, .79, -4.25], scale: [.83, 1.48, .58], color: '#34495a' },
  { id: 'control-socket', kind: 'cylinder', position: [-.65, 1.6, -4.25], scale: [.88, .16, .69], color: '#bd9a67' },
]

/** Editable inputs to the same Stage Characters component used by user projects. */
export function cinematicDocument(): StageDocument {
  const project = charactersDocument('La última señal', cinematicDuration, {
    ...structuredClone({ actors, shots, captions, objects }), environment: 'cinematic',
  })
  return { ...project, scenes: project.scenes.map(scene => ({ ...scene, loop: false })) }
}

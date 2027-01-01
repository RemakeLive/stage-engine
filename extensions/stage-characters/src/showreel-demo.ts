import type { AuthoringProps } from './scene-authoring.ts'
import type { SceneObject } from './rig/compositor.ts'

/** Portable showreel props used by docs and schema tests. Swap in a real bird GLB for production. */
export function showreelDemo(birdGlb?: string): AuthoringProps {
  const bird: SceneObject | undefined = birdGlb
    ? {
        id: 'bird',
        kind: 'model',
        name: 'Sparrow',
        position: [1.2, 4.2, -1],
        glb: birdGlb,
        life: { mode: 'flap', rate: 1.15, amplitude: 1, phaseMs: 40 },
        keys: [
          { at: 0, position: [1.2, 4.2, -1], rotation: [12, -20, 0], scale: [1, 1, 1] },
          { at: 8000, position: [-1.4, 5.1, 1.5], rotation: [8, 35, 0], scale: [1, 1, 1], interpolation: 'smooth' },
        ],
      }
    : {
        id: 'bird-proxy',
        kind: 'cone',
        name: 'Bird proxy',
        position: [1.2, 4.2, -1],
        scale: [0.35, 0.55, 0.35],
        color: '#6e8f6a',
        rotation: [90, 0, 0],
        keys: [
          { at: 0, position: [1.2, 4.2, -1], rotation: [90, -20, 0], scale: [0.35, 0.55, 0.35] },
          { at: 8000, position: [-1.4, 5.1, 1.5], rotation: [90, 35, 0], scale: [0.35, 0.55, 0.35], interpolation: 'smooth' },
        ],
      }
  return {
    background: '#141c28',
    lighting: { exposure: 1.05, fill: 0.7, fog: 0.85 },
    storm: {
      intensity: 1.2,
      position: [0, 0, -5],
      radius: 20,
      seed: 9,
      keys: [
        { at: 0, intensity: 0.25 },
        { at: 2200, intensity: 1.35 },
        { at: 7000, intensity: 0.7 },
      ],
    },
    shots: [
      { at: 0, from: [10, 5.2, 14], to: [0, 3.2, -2], fov: 36 },
      { at: 7500, from: [7.5, 4.2, 11], to: [0, 4, -3], fov: 32 },
    ],
    actors: [
      {
        id: 'sam',
        look: { kind: 'minecraft' },
        height: 5,
        path: [{ at: 0, x: -3.4, z: 6.2, yaw: 28 }],
        cues: [
          { at: 0, play: 'idle' },
          { at: 1600, play: 'amaze', fade: 220 },
          { at: 5200, play: 'cower', fade: 280 },
        ],
        gaze: { target: { point: [0, 10, -5] }, strength: 1 },
      },
      {
        id: 'alex',
        look: { kind: 'minecraft', slim: true },
        height: 4.8,
        path: [{ at: 0, x: -1.2, z: 7.1, yaw: 18 }],
        cues: [
          { at: 0, play: 'idle' },
          { at: 2100, play: 'point', fade: 200 },
          { at: 5600, play: 'amaze', fade: 250 },
        ],
        gaze: { target: { point: [0, 9, -5] }, strength: 0.95 },
      },
    ],
    objects: [
      bird,
      {
        id: 'plank',
        kind: 'box',
        position: [2.4, 0.55, 1.1],
        scale: [0.95, 0.14, 0.32],
        color: '#6b4a2b',
        physics: { body: 'dynamic', mass: 0.4, friction: 0.3, restitution: 0.12 },
      },
      {
        id: 'crate',
        kind: 'box',
        position: [-0.8, 0.7, 0.4],
        scale: [0.7, 0.7, 0.7],
        color: '#8b5a2b',
        physics: { body: 'dynamic', mass: 0.9, friction: 0.45 },
      },
      {
        id: 'barrel',
        kind: 'cylinder',
        position: [1.1, 0.6, 2.2],
        scale: [0.55, 0.9, 0.55],
        color: '#4d5a3c',
        physics: { body: 'dynamic', mass: 1.1, angularDamping: 0.2 },
      },
    ],
  }
}

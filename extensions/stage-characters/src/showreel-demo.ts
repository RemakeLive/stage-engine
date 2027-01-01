import type { AuthoringProps } from './scene-authoring.ts'
import type { SceneObject } from './rig/compositor.ts'

/** Portable showreel props used by docs and schema tests. Pass real bird GLBs for production renders. */
export function showreelDemo(birdGlb?: string, extraBirds?: Array<{ id: string; name: string; glb: string; position: [number, number, number] }>): AuthoringProps {
  const birds: SceneObject[] = []
  if (birdGlb) {
    birds.push({
      id: 'bird',
      kind: 'model',
      name: 'Sparrow',
      position: [1.4, 4.4, -0.6],
      glb: birdGlb,
      life: { mode: 'flap', rate: 1.05, amplitude: 1, phaseMs: 40 },
      keys: [
        { at: 0, position: [1.4, 4.4, -0.6], rotation: [10, -28, 0], scale: [1, 1, 1] },
        { at: 10000, position: [-1.8, 5.4, 1.8], rotation: [6, 42, 0], scale: [1, 1, 1], interpolation: 'smooth' },
      ],
    })
  } else {
    birds.push({
      id: 'bird-proxy',
      kind: 'cone',
      name: 'Bird proxy',
      position: [1.4, 4.4, -0.6],
      scale: [0.35, 0.55, 0.35],
      color: '#6e8f6a',
      rotation: [90, 0, 0],
      keys: [
        { at: 0, position: [1.4, 4.4, -0.6], rotation: [90, -28, 0], scale: [0.35, 0.55, 0.35] },
        { at: 10000, position: [-1.8, 5.4, 1.8], rotation: [90, 42, 0], scale: [0.35, 0.55, 0.35], interpolation: 'smooth' },
      ],
    })
  }
  for (const [i, bird] of (extraBirds ?? []).entries()) {
    birds.push({
      id: bird.id,
      kind: 'model',
      name: bird.name,
      position: bird.position,
      glb: bird.glb,
      life: { mode: 'flap', rate: 0.9 + i * 0.12, amplitude: 1, phaseMs: 80 * i },
      keys: [
        { at: 0, position: bird.position, rotation: [8, -15 + i * 20, 0], scale: [1, 1, 1] },
        {
          at: 10000,
          position: [bird.position[0] - 1.2, bird.position[1] + 0.7, bird.position[2] + 1.1],
          rotation: [5, 30 + i * 15, 0],
          scale: [1, 1, 1],
          interpolation: 'smooth',
        },
      ],
    })
  }
  return {
    background: '#04060a',
    lighting: { exposure: 0.92, fill: 0.28, fog: 1.15 },
    storm: {
      intensity: 1.4,
      position: [0, 0, -3.5],
      radius: 20,
      seed: 9,
      keys: [
        { at: 0, intensity: 0.55, position: [1.2, 0, -2.5] },
        { at: 1800, intensity: 1.5, position: [0, 0, -3.5] },
        { at: 5600, intensity: 1.65, position: [-0.6, 0, -4] },
        { at: 9500, intensity: 1.05, position: [-1.2, 0, -4.5] },
      ],
    },
    shots: [
      // Characters left-foreground; funnel + wall cloud stay dominant mid-frame.
      { at: 0, from: [6.4, 2.8, 12.8], to: [0.1, 4.8, -3.0], fov: 38 },
      { at: 4000, from: [5.8, 2.7, 11.6], to: [0, 5.0, -3.4], fov: 36 },
      { at: 8500, from: [5.4, 2.6, 11.0], to: [-0.1, 5.1, -3.6], fov: 34 },
    ],
    actors: [
      {
        id: 'sam',
        look: { kind: 'minecraft' },
        height: 5,
        path: [
          { at: 0, x: -1.8, z: 5.4, yaw: 24 },
          { at: 10000, x: -1.5, z: 5.0, yaw: 16 },
        ],
        cues: [
          { at: 0, play: 'idle' },
          { at: 1400, play: 'amaze', fade: 320 },
          { at: 5600, play: 'cower', fade: 380 },
        ],
        gaze: {
          target: { point: [0, 11, -4.5] },
          strength: 1,
          keys: [
            { at: 0, point: [0, 11, -4.5], strength: 0.85 },
            { at: 2500, point: [0, 12, -5], strength: 1 },
            { at: 7000, point: [-1, 8, -4], strength: 1 },
          ],
        },
      },
      {
        id: 'alex',
        look: { kind: 'minecraft', slim: true },
        height: 4.8,
        path: [
          { at: 0, x: -0.2, z: 5.9, yaw: 16 },
          { at: 10000, x: 0.2, z: 5.4, yaw: 6 },
        ],
        cues: [
          { at: 0, play: 'idle' },
          { at: 1900, play: 'point', fade: 260 },
          { at: 5200, play: 'amaze', fade: 300 },
          { at: 7800, play: 'cower', fade: 340 },
        ],
        gaze: {
          target: { point: [0, 10, -4.5] },
          strength: 0.95,
          keys: [
            { at: 0, point: [0, 10, -4.5], strength: 0.8 },
            { at: 3000, point: [1, 11, -5], strength: 1 },
            { at: 7500, point: [-2, 7, -3], strength: 1 },
          ],
        },
      },
    ],
    objects: [
      ...birds,
      {
        id: 'plank',
        kind: 'box',
        position: [2.6, 0.55, 1.3],
        scale: [1.1, 0.12, 0.28],
        rotation: [0, 18, 12],
        color: '#6b4a2b',
        physics: { body: 'dynamic', mass: 0.35, friction: 0.28, restitution: 0.14, angularDamping: 0.35 },
      },
      {
        id: 'crate',
        kind: 'box',
        position: [-0.9, 0.75, 0.5],
        scale: [0.65, 0.65, 0.65],
        color: '#8b5a2b',
        physics: { body: 'dynamic', mass: 0.85, friction: 0.42, restitution: 0.1 },
      },
      {
        id: 'barrel',
        kind: 'cylinder',
        position: [1.2, 0.65, 2.4],
        scale: [0.5, 0.85, 0.5],
        color: '#4d5a3c',
        physics: { body: 'dynamic', mass: 1.05, angularDamping: 0.25, friction: 0.4 },
      },
      {
        id: 'board',
        kind: 'box',
        position: [-2.2, 0.4, 1.8],
        scale: [0.85, 0.08, 0.35],
        rotation: [0, -25, -8],
        color: '#7a5a38',
        physics: { body: 'dynamic', mass: 0.28, friction: 0.25, restitution: 0.16, angularDamping: 0.3 },
      },
    ],
  }
}

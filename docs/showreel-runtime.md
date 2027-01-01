# Showreel runtime: life, storm, gaze and physics

Stage 3D can now drive a short showreel without baked GLB clips for every animal, without leaving weather to the cinematic room, and without offline-only collision baking. All four channels sample absolute layer time, so scrubbing and offline PNG/MP4 frames stay frame-accurate.

## Procedural life on models

Animals from the Stage Assets pack often have no embedded animation clip. Add an optional `life` record on a `kind: "model"` object:

| Field | Value |
| --- | --- |
| `mode` | `flap`, `walk`, `hop` or `swim` |
| `enabled` | Boolean. False restores the bind pose. Default true. |
| `rate` | Signed multiplier from −8 to 8. Default 1. |
| `amplitude` | Size from 0 to 2. Default 1. |
| `phaseMs` | Millisecond offset. Default 0. |

The binder looks for wing/leg node names (`Wing`, `WingL`, `Ala`, `Leg`, …), skips child meshes once a parent limb is classified, and falls back to whole-body rock, bob or wiggle on a single mesh. Side comes from Left/Right tokens (including camelCase `WingL` / `WingR`) or the node's local X. Flap pivots at the shoulder (body-facing edge of the wing bounds) and oscillates around an open pose with eased strokes, short glide holds and a synced body bob: folded bird wings beat about a positive open bias so tips never cross the torso; spread insect wings rise and fall through the authored rest. Legs keep their authored origin under `hop`/`walk` so hip pivots do not slide. It runs after GLB clip seeking, so a model can still play an embedded clip for the body while `life` drives secondary motion.

```json
{
  "id": "sparrow",
  "kind": "model",
  "position": [0, 3, -2],
  "glb": "<base64 GLB>",
  "life": { "mode": "flap", "rate": 1.2, "amplitude": 0.9, "phaseMs": 80 }
}
```

```ts
import { bindProceduralLife, type SceneObject } from './extensions/stage-characters/src/rig/index.ts'

function flap(model: SceneObject) {
  if (model.kind !== 'model' || model.voxel) return
  model.life = { mode: 'flap', enabled: true, rate: 1, amplitude: 1, phaseMs: 0 }
}
```

## Storm / hurricane

`props.storm` works in any room (village, cinematic or plain). It draws layered volumetric-looking clouds, a swirling dusty funnel with density falloff, wind-streaked rain, branching lightning that lights the clouds, a ground dust ring, and debris that orbits then flings outward. Intensity 1 is already dramatic; the range goes to 2. Intensity, position and radius can be keyed.
The first key holds before its start time. Later keys inherit omitted channels from the preceding sample. The vertical coordinate moves the complete storm along with its wind field.

| Field | Value |
| --- | --- |
| `intensity` | 0–2. Zero hides the effect. |
| `position` | Funnel center `[x,y,z]`. |
| `radius` | 1–500 world units. |
| `seed` | Integer seed for debris and flashes. |
| `keys` | Optional `{ at, intensity?, position?, radius? }[]`. |

```json
{
  "storm": {
    "intensity": 1.2,
    "position": [0, 0, -4],
    "radius": 18,
    "seed": 11,
    "keys": [
      { "at": 0, "intensity": 0.2 },
      { "at": 2500, "intensity": 1.4 },
      { "at": 7000, "intensity": 0.6 }
    ]
  }
}
```

`sampleStormWind(sample, point)` returns the same deterministic force field the physics sampler uses.

Cinematic `vfx.weather` remains for the Last Signal portal story. Prefer `storm` for general showreels.

## Character gaze and reactions

Actors accept an optional `gaze` block. After cue poses, the body turns toward the target and the head/torso finish the glance with eased blends.

| Field | Value |
| --- | --- |
| `target.point` | World `[x,y,z]` |
| `target.object` | Scene object id. Uses the world pose, including parent groups and simulated physics. |
| `target.actor` | Other actor id (chest height) |
| `strength` | 0–1 blend. Default 1. |
| `keys` | Optional timed overrides |

New cue presets:

- `amaze` — jaw-up stare with hands to the head
- `cower` — crouch and cover against wind
- `point` already existed for pointing at the storm

```json
{
  "id": "alex",
  "look": { "kind": "minecraft" },
  "path": [{ "at": 0, "x": -3, "z": 5, "yaw": 25 }],
  "cues": [
    { "at": 0, "play": "idle" },
    { "at": 1800, "play": "amaze", "fade": 250 },
    { "at": 5200, "play": "cower", "fade": 300 }
  ],
  "gaze": { "target": { "point": [0, 9, -4] }, "strength": 1 }
}
```

Painted Minecraft/Roblox eyes do not move independently; head pitch and yaw sell the glance.

## Deterministic physics

Objects may declare `physics`. Dynamic bodies use an in-house 120 Hz rigid-body step (gravity, ground, AABB pairs, storm wind). There is no Rapier/cannon dependency: seeking rebuilds from `t = 0` (or continues forward from a cache) so offline frames match the preview.

Physics bodies must be root objects. Remove the parent before enabling physics, or turn off physics before grouping a body. The solver uses world coordinates and rejects parented bodies to prevent invisible collisions. Primitive colliders project their rotated local extents into a world AABB, and dynamic bodies refresh that AABB as they tumble. Plane colliders follow the local XY surface with a thin Z margin. Gaze tracks the sampled body position.

| Field | Value |
| --- | --- |
| `body` | `static` or `dynamic` |
| `mass` | 0.01–1000. Default 1. |
| `friction` | 0–1. Default 0.4. |
| `restitution` | 0–1. Default 0.2. |
| `linearDamping` / `angularDamping` | Rates in 1/s (0–20). Each step multiplies velocity by `exp(−damping · dt)`. Defaults 0.5 and 1. |

```json
{
  "id": "crate",
  "kind": "box",
  "position": [2, 1.2, 0],
  "color": "#8b5a2b",
  "physics": { "body": "dynamic", "mass": 0.7, "friction": 0.35, "restitution": 0.15 }
}
```

**Why in-house:** Stage already samples absolute time. A WASM physics engine would need a bake pass or a heavy rewind cache for scrubbing. The fixed-step sampler stays tiny, seeded through the storm field, and easy to unit-test. Limits: no meshes beyond AABB proxies, no constraints/joints, soft tumbling rather than a full ragdoll, and a two-minute absolute simulation cap. Dynamic bodies hold their final pose after 120 seconds while authored static transforms continue to follow their keys.

## Minimal combined example

```ts
import { fromCatalog } from './extensions/stage-characters/src/project.ts'

const demo = fromCatalog({
  version: 1, name: 'Storm watch', width: 1280, height: 720, duration: 8000,
  props: {
    background: '#1a2230',
    storm: { intensity: 1.25, position: [0, 0, -5], radius: 20, seed: 9 },
    shots: [
      { at: 0, from: [10, 5, 14], to: [0, 3, -2], fov: 36 },
      { at: 7000, from: [8, 4, 11], to: [0, 4, -3], fov: 32 },
    ],
    actors: [{
      id: 'sam', look: { kind: 'minecraft' }, height: 5,
      path: [{ at: 0, x: -3.5, z: 6, yaw: 30 }],
      cues: [{ at: 0, play: 'idle' }, { at: 1600, play: 'amaze', fade: 220 }, { at: 5000, play: 'cower', fade: 280 }],
      gaze: { target: { point: [0, 10, -5] }, strength: 1 },
    }],
    objects: [
      { id: 'bird', kind: 'model', position: [1, 4.5, -1], glb: '/* embedded */',
        life: { mode: 'flap', rate: 1.1, amplitude: 1 },
        keys: [
          { at: 0, position: [1, 4.5, -1], rotation: [0, 0, 0], scale: [1, 1, 1] },
          { at: 8000, position: [-1, 5.2, 2], rotation: [0, 40, 0], scale: [1, 1, 1], interpolation: 'smooth' },
        ] },
      { id: 'plank', kind: 'box', position: [2.2, 0.6, 1], scale: [0.9, 0.15, 0.35], color: '#6b4a2b',
        physics: { body: 'dynamic', mass: 0.45 } },
    ],
  },
}, 8000, 'Storm watch')
```

## Reproduce

From the repository root, after dependencies are installed:

```sh
cd extensions/stage-characters && bun test tests/procedural-life.test.ts tests/storm.test.ts tests/gaze.test.ts tests/physics.test.ts
```

These suites assert schema validation, seek determinism and project round-trips for every channel.

For live editing regressions, serve the assembled Studio with Stage 3D enabled. Run `node extensions/stage-characters/scripts/check-showreel.ts http://localhost:4173/` from the repository root with Node 24 and Playwright Chromium. Substitute your preview URL including its trailing slash. This checks the standalone weather and body controls, then the first dynamic body edit and undo in Studio.

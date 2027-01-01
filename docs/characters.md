# Stage Characters

## Which editor do I need?

| Task | Entry point |
| --- | --- |
| Edit a Vue layer that draws WebGL, such as Yoru | [Hosted playground](https://remakelive.github.io/stage-engine/#yoru) |
| Edit actors, lights, cameras, GLBs or groups | [Stage 3D gallery](./project-api.md) on enabled sites or local Stage 3D at `/stage-3d/` in the assembled experimental build |
| Pose rigs and export a character project | `/characters/` in the experimental build |
| Compile the Characters component and export HTML | `/characters/studio/` in the experimental build |

[Stage Characters](https://github.com/RemakeLive/stage-engine/tree/25b5539d46cfc76594d2c52d1a6d7e5832de4e76/extensions/stage-characters) is an optional experiment. [Voxel import](https://github.com/RemakeLive/stage-engine/pull/126) and the [TypeScript fair recipe](https://github.com/RemakeLive/stage-engine/pull/127) merged into `experiment/decoupled-characters`. The [optional Pages build](./project-api.md) reuses its scene editor and compositor. The following instructions cover a pinned experimental revision with extra apps and example scenes. Keep it in a separate checkout. The current editor loads its projects from the [Stage Assets catalog](./project-api.md).

## Build the 3D editor

Start from a folder outside the main checkout with Node 24 and Bun 1.4.4. This pins the version used for the tours.

```sh
git clone --branch experiment/decoupled-characters https://github.com/RemakeLive/stage-engine.git stage-3d
cd stage-3d
git checkout 25b5539d46cfc76594d2c52d1a6d7e5832de4e76
bun ci
bun run build
bun run build:playground
cd extensions/stage-characters
bun ci
bun run build
cd ../..
node scripts/assemble-characters.mjs
node extensions/stage-characters/scripts/preview.mjs
```

Open `http://127.0.0.1:4186/stage-3d/` in a browser with WebGL 2. The site root is still the ordinary editor. Keep the server running while trying [Costa](./costa.md) and [Hanami](./hanami.md).

## Choose the right import

The [Stage Assets catalog](https://remakelive.github.io/stage-assets/) supplies original models, reusable groups and complete camera projects. Check the [catalog manifest](https://remakelive.github.io/stage-assets/assets/catalog.json) for each filename and its metadata. Save large downloads locally before importing.

| File | Stage 3D action | What remains editable |
| --- | --- | --- |
| `.stage.json` | Open document | Complete scene, actors, cameras and keys |
| `.stage-prefab.json` | Add object → Import structure | Parent group and individual objects |
| `.stage-voxels.json` | Add object → Import voxels | One model, its transform and build timing |
| `.glb` | Add object → Import GLB | Model transform, with its geometry baked in |
| Supported shader ZIP | World → Import shader ZIP | The supported final pass |

A project replaces the current scene. A structure adds objects. Start with **Examples → Empty scene** for a clear comparison. At time zero, position the parent to move the entire group. At a later time, edits can create animation keys. Preserve a copy with **Export Stage**.

<a name="try-the-built-in-scenes"></a>

## Try the experimental scenes

- **Orbital study** uses reusable objects. Switch to free view, orbit and return to the shot camera to compare framing without changing its keys.
- **The observatory** opens the 40-second *The Last Signal* cinematic. Scrub the weather and portal effects. To regenerate its JSON and HTML, run `node scripts/preview-cinematic.mjs` in `extensions/stage-characters` after the builds.
- **The village** shows a 32-second walk with two rigs and Spanish captions. In the rig editor, **Village story** downloads the editable project.
- [Stage Golden Hour](https://github.com/RemakeLive/stage-engine/tree/25b5539d46cfc76594d2c52d1a6d7e5832de4e76/extensions/stage-characters/examples/shaders) demonstrates the limited single-pass shader format. General shader packs can require features the importer lacks.

## Build a cottage and a fair

![Six views of the Lantern Fair](https://raw.githubusercontent.com/RemakeLive/stage-engine/25b5539d46cfc76594d2c52d1a6d7e5832de4e76/extensions/stage-characters/examples/feria/storyboard.webp)

1. Download the [cottage composition](https://remakelive.github.io/stage-assets/assets/voxel-cottage.stage-voxels.json). Import it as voxels. Select **50%** to reveal 99 of 199 pieces.
2. Change the duration from 4000 to 2600 ms. At the same two-second position, 153 pieces are now visible. Edit the source recipe to change individual pieces.
3. Follow the [Lantern Fair generator and offline capture guide](https://github.com/RemakeLive/stage-engine/tree/25b5539d46cfc76594d2c52d1a6d7e5832de4e76/extensions/stage-characters/examples/feria) to build the silent 46-second scene using Bun, Node and the pinned asset catalog. Compare the six timed houses with the separate foreground motion keys.

# Stage Characters (experiment)

Optional rig editor, animation authoring and runtime module. It has its own dependency tree, lockfile and tests. Stage Engine does not install or build it.

From the repository root:

```sh
bun ci
bun run build:playground
cd extensions/stage-characters
bun ci
bun run typecheck
bun run test
bun run build
cd ../..
bun run build
node extensions/stage-characters/scripts/check-compile.mjs
node scripts/assemble-characters.mjs
python3 -m http.server 4186 --directory dist-playground
```

Open http://localhost:4186/characters/ for the rig editor. Export a Stage JSON file and open it in http://localhost:4186/characters/studio/. Export HTML from the latter. The linked module and embedded PNG textures are included in the exported HTML, not downloaded at playback. The ordinary editor at / has no module registered.

The combined directory is a static deployment artifact. Both applications build separately; the assembly step adds only a trusted host entry for the optional module. Do not deploy the experiment over the production site. The temporary nested package is not a Bun workspace and is not published.

Compiler API: supply the text of `dist/stage-module.mjs` as `modules: { 'stage-characters': source }`. Pin the extension revision with your editable JSON. Existing saved JSON retains its module name. No automatic module discovery.

### Village story

In the rig editor, choose **Village story** to download a 32-second editable Stage
document, then open it in the optional Characters Studio. The sample uses the
existing Minecraft and Roblox rigs, joint clips, paths (including elevation),
camera shots and an opt-in procedural 3D village. The story has Spanish captions
and no audio. It does not alter the standard Stage editor or require game assets.

### Scene authoring and cinematic sample

Open the optional **3D Scene** workspace from the Characters rig editor. Author the
scene independently of the 2D layer composition: select an actor or primitive,
edit position/rotation/scale, add or remove objects and point lights, set camera
position/target/FOV and cuts, select rig motion cues, and scrub the timeline.
Lighting and effect controls preview using the same absolute-time renderer as export.

**The Last Signal** is an original 40-second showcase with Minecraft/Roblox rigs,
authored joint clips, moving cameras, an instanced observatory environment, animated
sky, weather and portal effects. The stage-characters module exposes the world,
scenery batch, effects and sampling APIs; the ordinary Stage editor remains independent.

To compile a reproducible editable JSON and self-contained HTML sample after
the core and extension builds, run this from the extension directory:

```sh
node scripts/preview-cinematic.mjs
```

No external textures, remote model assets or audio are required for this sample.

### Stage 3D compositor

Open `/stage-3d/` in the optional assembled site, or choose **Stage 3D** from an extension-enabled Stage Studio project. **Stage Studio** returns the current project directly, preserving other layers. No new dependency enters the normal Stage installation.

- Compose hierarchy with groups, primitives, point lights, visibility, names, duplication and local transforms.
- Set color, roughness, metalness, opacity and emission for primitives, and keyframe transforms with linear, eased or held interpolation.
- Use camera view or independent free perspective, with axis-constrained editing.
- Import self-contained GLB 2.0 models (8 MiB per asset; no network references or compressed extensions). Embedded vertices and materials survive standalone HTML export. Imported models preserve their source materials; skeletal GLB animation and compressed texture codec coverage are not yet part of this baseline.
- SDK: `createCompositor(scene)`, `SceneObject`, `sampleObject`, `encodeGLB` and `validateHierarchy`. The future asset catalog can emit these records without a runtime dependency on its website.

The stage-characters extension remains the optional implementation; the public compositor name is Stage 3D. The asset catalog is deliberately not bundled. This is an experimental branch, not a production deployment.

### Stage 3D scene scale and atmosphere

The generic compositor supports up to 2,048 editable objects, a 64 MiB exported JSON budget and 8 MiB per embedded GLB. The editor and optional Studio exchange documents through IndexedDB, with only a small tab-local handoff token in session storage. Export JSON for portable backups.

Select World to add a gradient sky, fog range/color, sunlight and floor visibility. Changes at nonzero timeline positions create atmosphere keys. Select Add object → Particles to create an absolute-time GPU emitter, with count, speed, spread and size controls. Its position and scale use the same transform tracks as other objects. Legacy cinematic presets retain their original lighting.

Select World → Render style → Voxel cinema for original procedural pixel variation on untextured surfaces and filmic tone mapping. Existing textured rigs and GLBs keep their texture maps. No Minecraft texture files or third-party shader packs are bundled.

To reproduce the voxel-town vertical demo, clone [stage-assets](https://github.com/RemakeLive/stage-assets) separately, build Stage and this extension, then run from this extension directory:

```sh
node scripts/voxel-town.mjs /path/to/stage-assets/public/assets dist/voxel-town
```

This creates an editable Stage JSON and a self-contained HTML, using only the catalog's GLBs plus the standard authoring primitives, rigs, camera tracks and atmosphere.

### Editable structures

Download a `.stage-prefab.json` from Stage Assets and use Add object → Import structure. A structure is inserted as a movable group of individually editable GLB parts with their original positions, rotations and scales. The file contains all required GLBs for offline use; a conventional combined GLB is also available from the catalog.

### World scale

Actors can have an explicit standing height in scene units. The default remains the original rig scale (five units for the Minecraft-style body), so existing projects are unchanged. For the one-unit voxel architecture, use a height of 1.85 units and place feet on the actual terrain surface. The voxel town example uses that scale consistently.

### Procedural terrain

World → Generate terrain activates a deterministic, one-block heightfield with 16×16 chunks, stepped soil/stone walls, meandering water, and batched procedural vegetation. Seed, size, relief, water level, biome and a flat building reservation are editable and serialized with the project. The renderer regenerates from the recipe at startup; HTML playback has no server or external asset requirement. Existing projects remain unchanged. Terrain is a visual surface generator, not a full Minecraft simulation; it has no caves, block physics, or automatic actor ground-following outside manually authored paths.

Worldgen architecture reference: [Horizon](https://github.com/horizon-rust/horizon) (8fec25f8, LGPL-3.0-or-later) has full vanilla generation in horizon-world with internal core, assets, SIMD and thread dependencies. [SteelMC](https://github.com/Steel-Foundation/SteelMC) (08d4986, AGPL-3.0-or-later) has a dedicated Rust worldgen crate with registry, math, utility and vanilla datapack build dependencies. Both are useful native reference implementations, but neither is a lightweight browser renderer dependency. Stage's independent generator uses its own code and original colors; no upstream code or Mojang assets are bundled. A future optional native adapter could produce chunks and item IDs via a versioned data contract after license and redistribution review.

### Classic shader pack import (experimental)

World → Import shader ZIP reads a bounded Iris/OptiFine-style archive containing `shaders/final.vsh` and `shaders/final.fsh`, plus local includes. This uses the public format described in [Horizon’s clean-room specification](https://github.com/horizon-rust/horizon/blob/main/docs/cleanroom/shader-packs-spec.md), not copied Horizon code. Stage presently supports only a pass-through vertex stage and one final fragment pass, with color/depth, resolution, camera near/far, and deterministic Stage timeline uniforms. It rejects packs with gbuffers, shadow/composite/deferred or dimension-specific stages, nontrivial properties and unsupported uniforms. Horizon's own WGSL .hshader API and arbitrary Minecraft shader packs are not supported yet. Shader source is embedded in exported JSON/HTML; only import trusted packs and verify redistribution rights. Original fixture: `examples/shaders`.

### Voxel build compositions (experimental)

Open the [Lantern Fair example](examples/feria/) for a self-contained cottage, a 46-second scene generator and offline frame capture.

Use **Add object → Import voxels** for a Stage Assets `.stage-voxels.json` file. The plan and embedded GLB occupy one model row. The inspector controls the whole object's transform and construction timing. Edit individual boxes in the source JSON and reimport. Static GLBs and editable prefabs retain their existing import paths.

Construction starts at the specified millisecond and reveals ordered boxes from the ground up. Each material has one instanced mesh with a visible prefix determined by absolute time. At the end of the duration all pieces are visible. The scene supports up to 100,000 pieces across all plans and 256 palette entries per plan, within the existing project and model size limits.

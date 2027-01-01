# Native 3D workspace experiment

Build the optional extension and Studio from the repository root.

```sh
bun ci
bun run build
(cd extensions/stage-characters && bun ci && bun run build)
VITE_STAGE_3D=1 bun run dev
```

In Studio, choose **3D** above the canvas. This pauses playback and opens the selected 3D layer or the first one in the current scene. If none exists, it adds one behind the existing layers in a single undoable edit. The layer fills the composition by default. Choose **2D** to adjust its placement and opacity or to see all layers together. An opaque foreground layer can cover it. Use the layer list to reorder the composition.

The same layer, object cursor and playhead survive switching views. The track beneath the selected layer shows the selected object's or camera's key times. Click a diamond to seek. Layer time starts at the clip's in-point. With **Auto** on, the first transform after time zero also captures the initial pose at zero. With it off, edit a static pose or an existing key, or add a key between animated poses before editing.

| With focus on the viewport | Action |
| --- | --- |
| W, E, R | Move, rotate, scale |
| Q | World or local axes. Scale always follows local axes. |
| S | Snap to 0.25 units, 15 degrees or 0.1 scale |
| F, C | Frame selection, return to the authored camera |
| K | Add or remove a transform or camera key |
| Escape | Cancel the current drag |
| Drag, Shift + drag, wheel | Orbit, pan, zoom |
| One finger, two fingers | Orbit, pan or pinch to zoom |

Choose **Free flight** beside Snap while paused. With the canvas focused, use **WASD** to move, **Space** to rise, **Shift** to descend and drag to look. Press **Esc** or click the button again to resume orbiting from that position. **C** restores the authored camera. Leaving the canvas, switching workspaces or starting playback ends flight. Navigation never writes camera keys.

The inspector edits parent-relative position, XYZ Euler angles in degrees and positive scale. World translation uses the inverse of the sampled parent chain. Rotation axes follow the chain of orientations, excluding inherited scale. Arbitrary world shear cannot be stored as a local transform. Reparenting retains local channels, which can change world placement. Orbit and framing are temporary views. Use the camera inspector to edit the shot.

## Integration boundary

Studio owns the document, command queue, history, transport, persistence and export. The optional viewport accepts validated primitives, groups, embedded GLBs, per-instance clips and material overrides, actor rigs, lighting, atmosphere tracks, camera shots, captions and two reviewed color grades. The native layer shares its material and clip inspectors with the standalone editor. The host recognizes the exact bundled adapter and loads its own fixed same-origin editor module. Arbitrary layer source remains in the normal isolated Stage player. The player module is linked only for documents using the adapter. Neither editor controls nor an editor camera are serialized. HTML export includes the renderer and works offline.

The prototype matches a specific adapter version. Future source changes need an explicit migration for existing JSON projects.

The optional package is built separately. The core and regular 2D development build need neither Three nor BlockRig. The feature is off for the embedded Studio UI. Studio opens the full tour catalog in place. The existing `/stage-3d/` entry supports older links, custom shaders and tools outside this workspace. The native inspector preserves embedded motion clips and supports editing cues and actor paths. Use the dedicated rig editor for bone-level clip authoring.

Large snapshots use IndexedDB. Wait for the saved indicator before leaving the page. Project JSON remains the portable copy. Opening a gallery item leaves the previous autosave intact until the first edit. The shared undo history can restore the previous project. The Project menu's search includes the source tour's ID and name as well as the localized display title.

## Browser verification

After building the extension, run the same checks used on the assembled Pages artifact.

```sh
VITE_STAGE_STATIC=1 VITE_STAGE_3D=1 bun run build:playground
node scripts/assemble-3d.mjs
bun x --no-install playwright install --only-shell chromium
node scripts/check-native-3d.mjs
node scripts/check-native-assets.mjs
node scripts/check-3d.mjs
node extensions/stage-characters/scripts/check-materials.mjs
```

The native check loads a local test document through Studio's file input. It exercises real mouse and touch drags, sampled parent transforms, keyboard focus, cancellation, a shared playhead and history, reopening JSON, 2D-only module removal, and offline frame pixels. Captures are written under `test-results/native-3d/`.

## Large 3D layers

Studio counts authored records, including hidden objects and groups. Existing projects keep their format. Readers built before these limits reject larger files.

| Quantity | Prior | Expanded |
| --- | ---: | ---: |
| Objects per layer | 8,192 | 81,920 |
| Subset other than groups, boxes and planes | 2,048 | 20,480 |
| Native point lights | 8 | 80 |
| Actors | 32 | 320 |
| Keys per track | 1,024 | 10,240 |
| Native object transform keys combined | 65,536 | 655,360 |
| Native parent links | 8 | 80 |
| Parts per prefab | 512 | 5,120 |
| Particles per emitter | 4,096 | 40,960 |
| Voxel pieces | 100,000 | 1,000,000 |

The standalone compositor limits scenes above 20,480 objects to 320 parent links. Each prefab placement consumes a slot and the parent group takes another. The independent 8 MiB GLB, 32 MiB expanded catalog model and 64 MiB native layer or standalone document budgets still apply. Repeated model references count towards expanded bytes. These limits interact, so some combinations cannot be serialized. The hosted Stage Assets project writer separately allows 2,048 objects, 1,024 camera keys and zero actors. Use local projects for larger scenes.

The renderer sends visible point lights to Three.js. They have no shadow maps. The directional sun casts a shadow at 2,048 × 2,048. Light counts affect shader compilation and pixel cost. Check the target device before relying on many simultaneous lights. Copy the project and hide unnecessary lamps to reduce the active count while keeping their transforms.

For scenes with at least 512 objects, 32 or more static opaque root boxes or planes with the same appearance can share an instanced draw per pass. Each item keeps its own ID for picking, framing, editing and undo. Parenting, hiding, adding transform keys or changing opacity moves an item out of its batch. Other primitives still share geometry and materials. Studio pages the object list in sets of 128. Large transparent surfaces, shadows, animation and many distinct materials can be substantially slower than plain boxes.

### Reproduce the capacity probe

After installing and building both packages as above, run from the repository root.

```sh
VITE_STAGE_STATIC=1 VITE_STAGE_3D=1 bun run build:playground
node scripts/assemble-3d.mjs
bun x playwright install --only-shell chromium
node scripts/measure-3d-capacity.mjs 8192 81920
```

The probe uses the assembled Studio in headless Chromium with SwiftShader and a fresh context per box grid. Use the previous checkout’s own probe when comparing older versions. The expanded probe checks the actual WebGL instanced draw size during offline playback. Opening ends when the first tree row and canvas are visible. Selection and hiding end when the corresponding DOM state changes. The heap delta is collected JavaScript heap usage after forced GC in the inspected target. It excludes GPU memory and is not peak process memory. The probe verifies undo at every size and tests JSON save, reopen and offline HTML playback at the largest size. These timings do not measure frame presentation or physical GPU speed.

## Continuous transitions inside one 3D layer

Keep the camera, sky and shared surfaces outside the animated groups. Select a group in Studio, open **Group transition** and enable it. Set the entry and exit start times in layer milliseconds, the duration of each movement, easing, signed entry direction and travel distance. Stagger neighboring groups to bring in individual pieces of scenery. A hidden group is still selectable in the hierarchy. Seek into its active interval to use the gizmo.

For example, this group rises four units over two seconds, holds, then recedes between 10 and 12 seconds.

```json
{
  "id": "rocks", "kind": "group", "position": [0, 0, 0],
  "reveal": { "enter": 2000, "exit": 10000, "duration": 2000,
              "direction": "up", "distance": 4, "easing": "smooth", "repeatMs": 16000 }
}
```

- Direction chooses a parent-space translation and the matching local scale axis. Entry grows from zero to authored size, and exit retraces that offset. Ordinary transform keys remain editable. Linear and smooth interpolation are available.
- Set exit earlier than entry to show the group across the loop boundary. Overlapping ramps use the smaller amount for an ordinary window and the larger for a wrapped window. Optional repeatMs must accommodate both ramps. The inspector's zero value removes repetition.
- One absolute-time sample drives composition, viewport, seeking and offline playback. A fully withdrawn group and its children are invisible to drawing and picking. The assets stay decoded for immediate reverse seeks. This controls rendering, without changing model byte limits or streaming assets out of memory.
- This is a layer feature for newer runtimes. Older Studio versions may reject the additional field. No scene opacity, duplicate camera, second player or executable shader input is involved.

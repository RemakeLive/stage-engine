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

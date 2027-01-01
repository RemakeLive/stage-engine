# Animate sky and water

Open a [3D project in Studio](./project-api.md#try-a-project), select **Lighting** in the scene tree and check **Animated outdoors**. Drag the playhead to move the sun and clouds. Increase **Rain** to add streaks, more cloud cover and softer daylight.

The [standalone editor](https://remakelive.github.io/stage-engine/stage-3d/) has the same panel under **World** and offers atmosphere keys for the sky, horizon and sun colors. The cinematic room uses its own lighting.

## Turn a GLB into a reflecting surface

1. Select a **Water model** and **Water material**. Pick a horizontal mesh with an explicit metallic-roughness material. Every primitive using that slot in this instance gets the effect. [Material edits](./model-materials.md), textures, vertex colors and transparency remain in use.
2. Start with **Sky** reflections. For reflected scenery, choose **Planar** and set **Water level (local Y)** to the authored surface height relative to the Stage model origin. Moving the model or a parent moves the plane. This setting controls the reflection plane only.
3. If a model already contains a painted sky, select **Sky dome model** and **Sky dome material**. This hides just that material, including unlit domes. Clear the binding to restore it.
4. Choose **Project → Save as JSON** in Studio or **Export Stage** in the standalone editor. Reopen the file and use **Export HTML** to play it offline. Turning off **Animated outdoors** removes its settings. **Undo** restores them.

For the current [Hanami Pond](./hanami.md) geometry, try the planting model with **Jade pond** at 11 seconds. Set local Y to `0.965753`, ripples to `0.62` and reflectivity to `0.97`. For [Costa](./costa.md), use **Turquoise bay** at `0.04348` and hide **Harbor sky** on the same model. Aim a camera from `[-19, 4.3, 13]` toward `[2, 0.5, 24]` with a 52° field of view during the first four seconds. Try azimuth 115°, elevation 9° and travel 22°. Recheck material indices and heights if the GLBs change. The current Studio catalog enables these effects by default on the Costa harbor and both Hanami garden projects. Earlier files retain their authored settings.

## Portable scene data

The optional `props.atmosphere.outdoors` object is scene-wide. Put it in the base atmosphere only. Omitting it preserves the original renderer. Use `outdoorDefaults()`, `outdoorSlots(model.glb)` and `validateOutdoors(settings, objects)` from the extension's `src/rig/index.ts`. For example, this configuration assumes a model with ID `lagoon` whose water is the first glTF material.

```json
{
  "version": 1,
  "cycleMs": 20000,
  "azimuth": 115,
  "elevation": 9,
  "travel": 22,
  "clouds": 0.45,
  "wind": 0.8,
  "rain": 0,
  "water": {
    "object": "lagoon",
    "material": "material:0",
    "level": 0,
    "ripples": 0.84,
    "reflectivity": 0.74,
    "reflection": "planar"
  }
}
```

- The cycle is an integer from 1,000 to 3,600,000 ms. Set it to the scene duration for one complete loop. Each frame uses absolute layer time. Sun azimuth is clockwise from −Z (0–360°), elevation is 1–90° and travel is a sinusoidal excursion of up to 180° on either side.
- Clouds, wind, rain, ripples and reflectivity range from 0 to 1. Water level ranges from −500 to 500. Only `water` and `dome` are optional. A dome uses only `object` and `material`. Both bindings must refer to different triangle surfaces in the default GLB scene. Voxel builds are excluded.
- A publisher can extend a [3D catalog payload](./project-api.md) with this data after its consumers support version 1. The [Stage Assets atmosphere adapter](https://github.com/RemakeLive/stage-assets/blob/7d2476cdc5d3d47ffab0b5c58ecc223fd344a308/sdk/atmosphere/stage.mjs) can still supply the base colors and atmosphere keys. Keep shader code, URLs and runtime state out of this object. Rebuild a mounted show after changing its model or surface bindings.

## Rendering limits

One horizontal water level and one optional dome per scene. Planar mode renders one extra 512 × 512 view without shadow maps and falls back to sky reflections for tilted model frames or cameras at or below the water. Use sky mode on slower devices. Ripples distort reflections without deforming geometry. The portable pass does not simulate refraction through scene depth, individual fish wakes or the full standalone viewers' atmospheric scattering.

After assembling the site, run `node extensions/stage-characters/scripts/check-outdoors.mjs`. The test compares fixed-camera frames, checks a reflected object and verifies JSON reopening and offline playback in Chromium.

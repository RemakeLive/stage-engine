# Edit GLB materials

Try [Hanami Pond](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami-pond) without importing a file. Select **Body 1** in the scene tree. Under **Model material**, change **Base color** to tint the first koi. Its tail and the other fish keep their original colors. Choose **Reset material** to restore the scales.

In [Stage 3D](./project-api.md), open a project, then choose **Add object → Import GLB**. Select the model and use **Model material** in the inspector. The number identifies the material even when names repeat. Duplicate the model and change its **Position X** to compare two finishes side by side.

- **Base color** multiplies the texture and any vertex colors. Choose white to see the untinted texture. **Roughness** and **Metalness** are factors between 0 and 1.
- **Replace PNG** appears for a material with a loaded base color texture. Use a local PNG up to 4 MiB and 1024 × 1024. The preview shows the texture before tinting. The original UV layout, sampler and alpha mode stay in effect.
- **Reset texture** keeps the other changes. **Reset material** restores the selected slot on this object. Use **Undo** to reverse an edit.
- **Export Stage** saves the original GLB and each object's edits. Reopen that JSON in Stage 3D or choose **Export HTML** for offline playback. The editor does not write changes into a separate GLB file.

## Apply a generated pattern

In the optional extension, use the exports from `extensions/stage-characters/src/rig/index.ts`. Call `listModelMaterials(model.glb)` on the Stage object's base64 GLB. Select the intended surface by its returned ID. Each ID uses the original zero-based glTF material index. Check the IDs again if you replace or re-export the model.

This example creates a warm two-tone pattern for a textured slot. A recipe can supply the same typed pixel array without shipping generator code to the player.

```ts
import { colorPixels, listModelMaterials, type SceneObject } from './src/rig/index.ts'

function applyPattern(model: SceneObject) {
  if (model.kind !== 'model' || !model.glb) return
  const surface = listModelMaterials(model.glb).find(slot => slot.textured)
  if (!surface) return

  const pixels = new Uint8Array([
    212, 122, 72, 255,   89, 47, 36, 255,
     89,  47, 36, 255,  212, 122, 72, 255,
  ])
  model.materialOverrides = {
    version: 1,
    slots: {
      ...model.materialOverrides?.slots,
      [surface.id]: {
        color: '#ffffff',
        roughness: 0.72,
        metalness: 0,
        baseColorTexture: colorPixels(2, 2, pixels),
      },
    },
  }
}
```

For a mounted show, draw the frame again after changing its scene object. Delete an entry from `slots` to restore that surface. Delete `materialOverrides` to restore every material on this instance.

## Version 1 limits

Each override uses a key such as `material:0` and at least one of the four fields above. Texture data has `format` equal to `rgba8-srgb`, integer width and height, and canonical base64 `data` containing exactly four bytes per pixel. Rows start at the top left, with straight alpha. Use `readColorPixels` to recover the bytes. The limit is 64 edited slots per object and 2,097,152 replacement pixels across the scene, including duplicates. The existing 64 MiB project limit also applies.

Only explicit standard metallic-roughness triangle surfaces in the default scene are eligible. All meshes using that slot within the object share its edit. Other maps, unlit surfaces and implicit materials remain unchanged. V1 rejects unknown IDs, invalid fields, external texture URLs and shader code. Recipes should match the model's authored UVs.

After [building the site](./project-api.md#build-and-check-the-site), run `node extensions/stage-characters/scripts/check-materials.mjs` from the repository root. This generates a two-material GLB in memory and compares rendered regions in desktop and mobile Chromium before and after JSON and HTML export. Outputs appear in `test-results/model-materials/`.

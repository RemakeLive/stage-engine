# Costa · Paseo del Sol

![Paseo del Sol, a coastal street lined with housing, shops and street furniture](https://remakelive.github.io/stage-assets/assets/costa-paseo.webp)

[Stage Assets gallery](https://remakelive.github.io/stage-assets/) · [Camera stills and floor plans](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/costa) · [Download inventory](https://github.com/RemakeLive/stage-assets/blob/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/downloads.md)

On enabled sites, [open the Costa tour](https://remakelive.github.io/stage-engine/stage-3d/?project=costa) and press **Play**. Use the [Stage 3D guide](./project-api.md) to save a copy.

Costa is on Stage Assets main through [PR #2](https://github.com/RemakeLive/stage-assets/pull/2). For a local alternative use the [experimental Stage 3D editor](./characters.md#build-the-3d-editor) to open its projects. Save the linked JSON files locally. If the browser displays text, use **Save page as** and keep the original filename.

## Watch the tour

1. Save [Costa · Del paseo al ático](https://remakelive.github.io/stage-assets/assets/costa-tour.stage.json). Choose **Open document** in Stage 3D.
2. Play the 20-second tour from the avenue into Casa Mirador and the furnished penthouse at Ola. Pause near **16 s** and compare the framing with the [reference views](https://github.com/RemakeLive/stage-assets/blob/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/costa/README.md).
3. Inspect the ten camera keys. Use **Export Stage** to save changes. The stills use an extra ambient occlusion pass, so lighting can differ in the editor.

## Edit the street

Use the full experimental build for the empty scene preset.

1. Save the [Paseo del Sol structure](https://remakelive.github.io/stage-assets/assets/costa-paseo.stage-prefab.json). Choose **Examples → Empty scene** and **Add object → Import structure**.
2. Expand **Paseo del Sol**. There are 30 placements under one parent. Move the parent to reposition the street or select one child to move that building or prop. The camera tour is a different file.
3. Export the project and reopen the saved JSON with **Open document**. If your device struggles, import the [distant street GLB](https://remakelive.github.io/stage-assets/assets/costa-paseo-distant.glb) as a single model instead.

## Explore the collection

Save a tour from the middle column, open it as a document and pause on the detail in the last column. Check the [inventory](https://github.com/RemakeLive/stage-assets/blob/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/downloads.md) for separately placed rooms, furniture, Parada 07 and the MIGA café.

| Reference | Stage download | Inspect |
| --- | --- | --- |
| [Casa Lumbre](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/lumbre) | [House tour](https://remakelive.github.io/stage-assets/assets/costa-lumbre.stage.json) | Follow the move from street to water garden |
| [Cruce del Sol](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/sol) | [Drive-by](https://remakelive.github.io/stage-assets/assets/costa-sol.stage.json) | Track the wagon through the intersection |
| [Nido](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/nido) | [Apartment](https://remakelive.github.io/stage-assets/assets/costa-nido.stage.json) | Inspect the cabinets and tiled shower |
| [Alto](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/alto) | [Villa](https://remakelive.github.io/stage-assets/assets/costa-alto.stage.json) | Scrub through the mountain villa assembly |
| [Patio Sur](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/patio) | [Light](https://remakelive.github.io/stage-assets/assets/costa-patio-lite.stage.json) · [Full](https://remakelive.github.io/stage-assets/assets/costa-patio.stage.json) | Compare the mixed-use district at two detail levels |
| [Kiri](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/kiri) | [Light](https://remakelive.github.io/stage-assets/assets/costa-kiri-lite.stage.json) · [Full](https://remakelive.github.io/stage-assets/assets/costa-kiri.stage.json) | Compare the garden house layout during assembly |
| [Trazo](https://github.com/RemakeLive/stage-assets/tree/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/docs/trazo) | [Light](https://remakelive.github.io/stage-assets/assets/costa-trazo-lite.stage.json) · [Full](https://remakelive.github.io/stage-assets/assets/costa-trazo.stage.json) · [Clay](https://remakelive.github.io/stage-assets/assets/costa-trazo-clay.stage.json) | Compare Casa Senda’s structure with the material study |

## Rebuild the files

Use Node 24 and Bun 1.4.4 in a separate checkout. The [download writers](https://github.com/RemakeLive/stage-assets/blob/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/scripts/costa/downloads.mjs) embed meshes at build time. The large tour files live in the generated site.

```sh
git clone https://github.com/RemakeLive/stage-assets.git costa
cd costa
git checkout 4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4
bun ci
bun run build
```

Look under `dist/assets/` for `costa-tour.stage.json` and `costa-paseo.stage-prefab.json`. Use `bun run downloads` for documents alone. The original models, textures, layouts and rendered stills are CC0. The code and shared adapter retain their [MIT notices](https://github.com/RemakeLive/stage-assets/blob/4e5399e21cad9960ee96ba82617c5b3d1f3ecdf4/ASSET-LICENSE.md).

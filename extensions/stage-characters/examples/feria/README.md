# Villa Brisa · Lantern Fair

![Six frames of the offline example](storyboard.webp)

The [cottage](cottage.stage.json) opens directly in Stage 3D. Its 199 pieces, pixel textures, GLB and Vue component travel together. The longer example recreates the animation workflow with original illustrated cards, a color-defined lead character, and six timed background houses. The public scene is silent. It has no third-party screenshots, voice recordings, music or video.

## Try the importer

1. Follow the [optional extension build](../../README.md) and open [Stage 3D](http://127.0.0.1:4186/stage-3d/). Open the cottage document. Select **Plains cottage**.
2. In **Voxel construction**, jump to 0%, 50% and 100%. At two seconds you should see 99 pieces out of 199. Change the duration from 4000 to 2600 ms. At the same time you now see 153. Jump back to the start, set X to −4 and press Play.
3. To start from a plan instead, create an empty scene and use **Add object → Import voxels** with [the source composition](https://github.com/RemakeLive/stage-assets/blob/1c54d5ad9fe9492814d11da5bb8f16bd5ce64db9/public/assets/voxel-cottage.stage-voxels.json). Download the raw JSON. A composition is one model with an ordered reveal. For separately editable objects, use **Import structure** with a Stage prefab such as `structure-garden-farm.stage-prefab.json`.
4. **Export Stage** saves a source-bearing project. Reopen that JSON, then choose **Stage Studio → Export HTML**. Open the resulting file without a network connection in a WebGL 2 browser.

## Generate and render the 46-second scene

Run from the Stage Engine root after building the optional extension. Use Bun for the local TypeScript recipe and Node.js for capture. The pinned Stage Assets checkout already includes its generated catalog. Video encoding needs FFmpeg with libx264 and FFprobe on PATH.

```sh
git clone https://github.com/RemakeLive/stage-assets.git ../stage-assets
git -C ../stage-assets checkout 1c54d5ad9fe9492814d11da5bb8f16bd5ce64db9
demo=extensions/stage-characters/examples/feria
bun "$demo/generate.ts" ../stage-assets/public/assets ../Feria.stage.json
(cd extensions/stage-characters && bun x --no-install playwright install chromium)
node "$demo/render.mjs" ../Feria.stage.json ../feria-check
```

Open `../Feria.stage.json` in the editor, or open `../feria-check/index.html` offline. The renderer compiles the real Characters component with the bundled module and captures twelve sample frames in offline Chromium. Use the following commands for all 1,104 frames and a silent portrait MP4. This can take a while on software WebGL.

```sh
node "$demo/render.mjs" ../Feria.stage.json ../feria-frames --all
node "$demo/encode.mjs" ../Feria.stage.json ../feria-frames ../Feria.mp4
```

## How the scene works

- `scene.json` holds the initial cast, captions and world. `layout.json` places the garden, paths, trees and houses. The generator embeds each GLB, the ordered plans and the current Vue source.
- At 10–16 s, scrub the houses. Each has one build track. At 16–32 s, inspect the fruit stall, forge and mill. These foreground props use individual transform keys for falling, bouncing, turning and emitting dust. The original short used these keys before the reusable importer existed.
- In `motion.ts`, edit `drop` for the bounce and `dances` for choreography. Edit `market.json` for the awning and the `shots` array in `scene.json` for camera cuts. `generate.ts` joins these with the catalog. The five actors share a 20-frame beat grid. [The cue sheet](beats.csv) reserves 7.500–10.000 s and 36.500–41.500 s for optional user audio. End frames are exclusive.
- The clock advances by explicit seeks. A 24 fps output does not measure real-time rendering speed. The original short also cut in editor footage and mixed voices, sound effects and animated type in postproduction.

The code and original scene recipes use the repository MIT license. The embedded cottage and linked Stage Assets models are [CC0 1.0](https://github.com/RemakeLive/stage-assets/tree/1c54d5ad9fe9492814d11da5bb8f16bd5ce64db9). These examples use the existing optional Characters runtime and its dependencies.

# Hanami · A year in the park

![Flowering trees beside a red bridge in the annual Hanami garden](https://raw.githubusercontent.com/RemakeLive/stage-assets/f31084e00baa996dcb8fdac1379d8c80004a59ad/public/assets/hanami-year.webp)

[Annual garden guide](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/year.md) · [Botanical preview](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/year-natural.webp) · [Voxel preview](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/year-voxel.webp)

On enabled sites, [open the Hanami spring walk](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami). Press **Play**, pause near **6 s** and select a cherry tree to change its visibility. [Save an editable copy](./project-api.md). The 22-second spring tour uses a lighter scene than the annual editor below.

In [Hanami Pond](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami-pond), select **Body 1** to [change the first koi’s material](./model-materials.md). The walk and pond are editable Stage 3D projects. For seasonal foliage and tree exports, open the separate [annual garden editor](https://remakelive.github.io/stage-assets/recipes/year.html). For a single static tree you can also [download the spring Yoshino GLB](https://raw.githubusercontent.com/RemakeLive/stage-assets/f31084e00baa996dcb8fdac1379d8c80004a59ad/public/assets/hanami-sakura.glb).

## Build the annual editor

Use Node 24 and Bun 1.4.4. This pins the published revision of the [garden sources](https://github.com/RemakeLive/stage-assets/tree/f2a83c3cacdd75deca9116e1d4b75a8790dd4d8b/scripts/hanami).

```sh
git clone https://github.com/RemakeLive/stage-assets.git hanami
cd hanami
git checkout f2a83c3cacdd75deca9116e1d4b75a8790dd4d8b
bun ci
bun run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4191 --strictPort
```

Visit `http://127.0.0.1:4191/` and choose **Explore the year**. Alternatively open `dist/recipes/year.html` offline with WebGL 2. Select **Light** on a slower device.

## Detach a blossom

1. Stay in **Bridge view**. Choose **Peak bloom**, then **Jun**, **Autumn color** and **Jan**. The same fifteen trees keep their positions as the crowns change.
2. Return to peak bloom. Select **14 · Yoshino** and turn off **Flowers**. Only that tree loses its flowers. Re-enable the layer.
3. Choose **Pick a cluster** and click a blossom spray. Inspect the anchor number. Change the date and return. **Restore tree** resets removals, masks and the local offset.
4. Change **Tree offset** to stagger flowering by up to 20 days. Compare **Botanical** with **Voxel**. They share the calendar but use different sockets, so individual removals stay with each style.
5. Try **23 · Nara** in October for acorns and **24 · Matsu** in January for evergreen needles. Save the changes with **Save plan** before reloading.

Wood and seasonal decorations are separate. **Wood** exports the rest mesh. **Anchors** exports matching attachment data, including a checksum, joint indices and local coordinates. Keep the pair aligned. The [seasonal model](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/phenology.md) illustrates one annual cycle. Climate controls shift estimated growth windows. Picking can reach through intervening branches.

## Take a tree or the whole year into Stage

| Goal | Action |
| --- | --- |
| Keep changing the calendar and removed sprays | Save plan, then Open plan in the annual editor |
| Keep a particular tree on this date | Download **Tree GLB** and use **Add object → Import GLB** in Stage 3D. The pose is static, without airborne particles or the rest of the garden. |
| Edit the animated grove | Choose **Year · Stage** or locate `dist/assets/hanami-year.stage.json`. Use **Open document** in [Stage 3D](./characters.md#build-the-3d-editor). |

The default Stage project is a precomputed 30-second animation. Pause at **0**, **7.4**, **11.4** and **26.3 s** for winter, bloom, summer and autumn. Expand the grove and edit a tree’s crown zones. **Export Stage** saves the edited project.

To regenerate the animation from a saved plan, copy the plan to `plan.json` in the Hanami checkout and run this in a second terminal.

```sh
node scripts/hanami/year-stage.mjs --plan plan.json
```

Open `test-results/year/custom.stage.json`. The exporter transfers climate, offsets, wind and layer masks for flowers, foliage and falling elements. The animation starts in January with botanical trees. Individual removals, the selected date, voxel style, buds, fruit and frost remain in the browser plan. Choose **Tree GLB** to preserve an individual removal in a static model.

## Other garden examples

- **Grow a tree** opens the [nursery](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/README.md). Change species, height and branching, then export a GLB. The offline copy is `dist/recipes/hanami.html`.
- Open `hanami-light.stage.json`, `hanami-camera.stage.json` or `hanami-voxel.stage.json` under `dist/assets/`. Compare the three 22-second walks at the blossom arch at **6 s** and the pavilion at **16.7 s**.
- In [Spring breeze](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/hanami/breeze.md), compare wind settings at **9.65 s** in `dist/recipes/breeze.html`. Open `dist/assets/hanami-breeze.stage.json` for the editable adaptation.

See the [five generated downloads](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/docs/downloads.md#hanami-files) and [licenses](https://github.com/RemakeLive/stage-assets/blob/f31084e00baa996dcb8fdac1379d8c80004a59ad/ASSET-LICENSE.md). The original Hanami assets are CC0. The generator, Three.js and Stage component retain MIT notices.

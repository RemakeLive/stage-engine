# Stage 3D project API

## Try a project

On sites with Stage 3D enabled, open **Project → Stage 3D**. Select [Costa](https://remakelive.github.io/stage-engine/stage-3d/?project=costa), [Hanami](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami) or [Hanami Pond](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami-pond) to open an editable copy in a new tab. The existing 2D project stays open.

1. Choose **Play** or scrub the timeline. Pause and select an object in the scene tree. Toggle its visibility or drag it in the viewport. Use **Undo** to compare.
2. Choose **Export Stage** for an editable JSON file. Return to [Stage 3D](https://remakelive.github.io/stage-engine/stage-3d/) and choose **Open a saved project** to reopen it. Changes live in memory until you save.
3. Choose **Export HTML** for an offline player. Wait for the download before disconnecting. Playback and editing require a WebGL 2 browser.

If a transfer fails, use **Retry** or open a previously saved file. A clean first visit requires the editor and catalog online. For a local build, see below or use the [full experimental toolset](./characters.md#build-the-3d-editor).

To change an imported model’s finish, see [Edit GLB materials](./model-materials.md).

## Publish a new example

The gallery discovers projects through the [Stage Assets API v1 contract](https://github.com/RemakeLive/stage-assets/blob/65bbd32e6eba102cf5c5a1bd3ca15090c8248ae7/docs/project-api.md). Add a stable ID, bilingual labels, a WebP thumbnail and a reviewed scene to the **publisher**. Run its documented build and test commands. Once its Pages output updates and caches refresh, compatible projects appear without an editor rebuild. Share a link using `stage-3d/?project=<id>`. Keep the ID when changing the scene.

The typed client in `playground/src/project-api.ts` reads `https://remakelive.github.io/stage-assets/api/v1/projects.json` when the menu opens. Only thumbnails and metadata are needed for discovery. A deep link repeats discovery in the new tab, then downloads one content-addressed binary. A project ID cannot select an origin or a script. The client requires exact sibling filenames, refuses redirects on data requests, checks both byte counts and verifies SHA-256 before decompressing. HTTPS identifies the trusted publisher. A hash from that publisher alone cannot authenticate it.

V1 supports a single looping Characters layer with embedded objects and camera shots. Use an integer duration from 16 to 3,600,000 milliseconds and at most 1,024 keys on each track. The declared background sets the scene color unless atmosphere settings override it. The editor validates scene data and supplies its own Vue adapter and player. The catalog accepts no custom components, actors or shaders. The file picker accepts compatible saved projects with the matching adapter. The annual garden and the rig authoring app remain separate tools.

## Build and check the site

Use Node 22 and Bun 1.4.4 at the repository root. The optional editor has its own lockfile and compiler step. The root package, ordinary playground build and existing nine examples work independently.

```sh
bun ci
bun run build
VITE_STAGE_STATIC=1 VITE_STAGE_3D=1 bun run build:playground
(cd extensions/stage-characters && bun ci && bun run build && bun run typecheck && bun run test)
node scripts/assemble-3d.mjs
bun x --no-install playwright install --only-shell chromium
node scripts/check-3d.mjs
```

The smoke test serves the assembled site at `/stage-engine/`. Chromium receives simulated cross-origin responses for two new IDs, so CI is independent of the published catalog. To exercise real generated files before either deployment, run `node scripts/check-3d.mjs ../stage-assets/dist/api/v1` after building the publisher alongside this checkout. Inspect screenshots, edited files and offline players under `test-results/scene-editor/`.

For interactive use after the publisher is available, run `node node_modules/vite/bin/vite.js preview --outDir dist-playground --base /stage-engine/ --host 127.0.0.1 --port 4190 --strictPort` and visit `http://127.0.0.1:4190/stage-engine/`.

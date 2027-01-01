# Project gallery and catalog API

<a name="stage-3d-project-api"></a>

## Try a project

Open the [playground](https://remakelive.github.io/stage-engine/). A fresh session starts with a blank project. Choose **Browse examples** to open the project menu. The editor fetches metadata and previews as you browse. Selecting an item downloads its source or scene data.

| Where | What opens | Try it |
| --- | --- | --- |
| **Project → Examples** | A Vue project in the current editor | [Engine build](https://remakelive.github.io/stage-engine/#engine) · [Onda Corta](https://remakelive.github.io/stage-engine/#animation) · [More walkthroughs](./examples.md) |
| **Library** | A reusable block for the current project | Add a [scoreboard or a signal-driven alert](./examples.md#reusable-blocks) |
| **Project → Examples** on 3D-enabled sites | A native 3D layer in the same Studio workspace | [Costa](https://remakelive.github.io/stage-engine/#costa) · [Hanami](https://remakelive.github.io/stage-engine/#hanami) · [Koi pond](https://remakelive.github.io/stage-engine/#hanami-pond) |

**Vue projects.** Save your work before switching. Choose **Play** or scrub the timeline. Open **Code**, edit a component and choose **Apply**. To keep the Vue source, use **Project → Save as JSON**. Reopen the file with **Project → Open a JSON file**.

**Stage 3D.** Use a WebGL 2 browser. Choose **Play**, pause and select an object in the scene tree. Drag it in the viewport, [play its GLB clips](./model-animation.md) or [edit its materials](./model-materials.md). Use **Undo** to compare. Switch to **2D** for the full composition or **3D** for the current layer. Save and reopen JSON from **Project**. Original single-layer Characters downloads with the bundled adapter also open here. The [standalone editor](https://remakelive.github.io/stage-engine/stage-3d/) remains available for custom shader packs and legacy tools. For birds without clips, storms, character gaze and deterministic debris, see the [showreel runtime](./showreel-runtime.md).

## Offline use

Opening an example for the first time needs the editor and publisher online. The Vue editor can reuse the index for the current page. Reload to pick up newly published entries. If a rollout removes a file while the editor is open, Stage revalidates the index on HTTP 404. It tries the replacement once only if the same ID and editor now reference a different file. Cancellation and integrity failures stop the load. Choose **Cancel** during a download to stop it. If the catalog is unavailable, choose **Retry** when the connection returns or open a saved JSON file in a working editor. Adding a new block still needs the catalog. The [motor player](https://remakelive.github.io/stage-engine/engine.html) and [Yoru downloads](https://remakelive.github.io/stage-engine/yoru.html) keep their original URLs and load their projects online.

For a standalone player, choose **Export HTML** and wait for the download before disconnecting. The [offline export guide](./export.md#check-html-offline) explains how to verify embedded media. Save the JSON separately for future edits.

## Publish a new example

The [Stage Assets publisher](https://github.com/RemakeLive/stage-assets/blob/eb5089e53e64f4d4d629103dedb010f1a846976c/docs/project-api.md) owns the sources, previews and [version 2 index](https://remakelive.github.io/stage-assets/api/v2/projects.json). A compatible addition needs only a publisher update.

1. In Stage Assets, follow an existing [project or block](https://github.com/RemakeLive/stage-assets/tree/eb5089e53e64f4d4d629103dedb010f1a846976c/examples). Choose a stable ID. Preserve it on later edits so saved links still work. Add English and Spanish labels, a thumbnail and the required license notices.
2. For a Vue project, add `examples/<id>/document.ts`, `examples/previews/<id>.jpg` and an entry in the [publisher catalog](https://github.com/RemakeLive/stage-assets/blob/eb5089e53e64f4d4d629103dedb010f1a846976c/examples/catalog.mjs). Supply English and Spanish categories and descriptions. The [thumbnail helper](https://github.com/RemakeLive/stage-assets/blob/eb5089e53e64f4d4d629103dedb010f1a846976c/docs/project-api.md#refresh-thumbnails) can render the JPEG using a local Stage Engine build.
3. Review Vue source, dependencies, embedded media and sample signal data. Run `node scripts/example-api.mjs --inspect` in Stage Assets to see the SHA-256 digests of the decoded payloads. Update only the reviewed entries in [`examples/reviewed.json`](https://github.com/RemakeLive/stage-assets/blob/eb5089e53e64f4d4d629103dedb010f1a846976c/examples/reviewed.json). Test the generated files against the editor as described below.
4. After Stage Assets publishes and caches refresh, find the new entry in the menu. Share any project as `/stage-engine/#<id>`. Existing `/stage-engine/stage-3d/?project=<id>` links keep opening the legacy editor.

From a Stage Assets checkout, build both API versions with Node 24 and Bun 1.4.4.

```sh
bun ci
bun run test
bun run build
bun run build:api
```

For a Vue-only test catalog, run `bun ci` and `bun run build:2d` instead. This build omits the Stage 3D entries.

## How the editor loads projects

Run `await stageControl.execute("list_catalog")` in the playground console to inspect the same metadata used by the menus. The [CLI](./cli.md#control-a-local-editor) can also query the open editor.

The [typed editor client](https://github.com/RemakeLive/stage-engine/blob/main/playground/src/project-api.ts) reads `/stage-assets/api/v2/projects.json` from the fixed HTTPS publisher. The index has `version: 2`, a `projects` list and a `blocks` list. The editor chooses the allowed file path from the item type. A URL fragment, query string or host message can select an ID. It cannot supply a publisher, bundle or module URL.

| Entry | Download | Contents after decompression |
| --- | --- | --- |
| `stage-2d` | `api/v2/<id>-<sha256>.bin` | Version 1 object with `document` including Vue source, `samples` for signals and an optional `start` document |
| Block | `api/v2/block-<id>-<sha256>.bin` | Version 1 object with a `block` containing Vue source, styles, layer settings and optional signal data |
| `stage-3d` | `api/v1/<id>-<sha256>.bin` | Version 1 scene data with the original WebP preview served separately |
| `stage-3d` with `models-v2` | `api/v2/<id>-<sha256>.bin` | Scene data, a unique model table and optional built-in grade |

The optional `tours.json` supplement is another bounded 64 KiB directory. Both editors merge entries by stable ID and accept the source tour ID as an alias. If the supplement is temporarily unavailable, Studio keeps the base menu and offers a retry. A models-v2 package permits 24 MiB compressed and 48 MiB decoded. It may reuse up to 16 matching GLBs, downloaded four at a time, under the fixed publisher's assets directory. Each file has an exact byte length and digest. The limits are 8 MiB per model and 32 MiB for all placements after expansion. Saved JSON and offline HTML each include all models.

The supplement can supply an [outdoor environment](./outdoors.md) for an existing scene. The loader applies it to the freshly decoded base atmosphere before checking the selected GLB surfaces. Conflicting settings are rejected. This keeps earlier project downloads and their hashes intact.

The base index allows 64 KiB, up to 64 projects and up to 64 blocks. A project can use up to 12 MiB compressed and 32 MiB decoded. A block can use up to 1 MiB compressed and 2 MiB decoded.

The client checks the metadata and exact filenames. It requests data without credentials, refuses redirects, checks the compressed length and SHA-256 before decompressing, then checks the decoded size and validates the content. The digest detects mismatched bytes. Trust in the index comes from the configured publisher and its review process.

**Vue projects and blocks contain code.** Only reviewed first-party examples belong in the catalog. Stage compiles Vue locally and runs the preview in the [isolated player](./components.md#native-apis), a sandboxed iframe with an opaque origin. Catalog audio must be embedded because the host decodes it outside the iframe. Do not evaluate downloaded source in the host or give it access to host credentials. The `stage-2d` editor supports timelines, overlays, presentations and Vue components that draw WebGL scenes such as Yoru.

**Stage 3D projects contain scene data.** The editor supplies its own Characters adapter and player. The format supports one looping layer with embedded objects and camera shots. It excludes custom components, actors and shaders. Use an integer duration from 16 to 3,600,000 milliseconds and at most 10,240 keys per track in the editor. The hosted Stage Assets writer accepts 1,024 camera keys and 2,048 objects per entry. The background sets the scene color unless atmosphere settings override it. Configure [animated sky and water](./outdoors.md) in the base atmosphere. Studio reconstructs the [annual garden](./hanami.md) using a reviewed built-in color grade. Add actors in the hierarchy or open existing projects with compatible [rig data](./characters.md).

### Synchronized audio for Stage 3D

To add a soundtrack to a single v1 scene, keep its compressed scene and base index unchanged. Add an optional `audio` object with exactly three fields to the scene's `projects` row in `api/v2/tours.json`. Put the MP3 alongside that supplement. Earlier editors ignore the new field and can still open the silent scene.

| Field | Value |
| --- | --- |
| `file` | `<project-id>-<sha256>.mp3`, a filename without a path |
| `bytes` | Exact byte length, at most 8 MiB for audio and 12 MiB for the compressed scene and audio together |
| `sha256` | Lowercase SHA-256 digest of the complete MP3, including any headers |

Export one MPEG-1 Layer III stream at a fixed 32, 44.1 or 48 kHz. Constant and variable bit rates are supported. A single plain ID3v2.3 or ID3v2.4 tag of up to 64 KiB may precede the frames. Keep the scene at most 120 seconds long. The nominal frame count must match the scene duration within three frames to allow for an encoder's Xing header, delay and padding. Verify the actual decoded loop in the player before publishing. The frame check alone cannot guarantee a seamless join.

Stage downloads audio only on opening the scene. After checking length, digest and frame layout, the adapter embeds a looping `soundtrack` clip at time zero. The normal scene clock and audio controls handle seeking and muting. Choose **Enable audio** in Studio or activate sound in the exported player. JSON and standalone HTML retain the audio without any external URL. A rejected download fails the open. Sequences, chapters and `models-v2` rows cannot request an audio file.

## Build and check the site

Use Node 22 or later and Bun 1.4.4 at the Stage Engine repository root. The core library and ordinary editor build independently of the catalog and the optional 3D extension. To include Stage 3D, install and build it separately.

```sh
bun ci
bun run build
VITE_STAGE_STATIC=1 VITE_STAGE_3D=1 bun run build:playground
(cd extensions/stage-characters && bun ci && bun run build && bun run typecheck && bun run test)
node scripts/assemble-3d.mjs
bun x --no-install playwright install --only-shell chromium
node scripts/check-3d.mjs
node scripts/check-native-assets.mjs
```

The smoke test serves the assembled site at `/stage-engine/`. Chromium receives simulated cross-origin responses for two new IDs. To test generated files before publication, build the publisher alongside this checkout.

```sh
node scripts/check-catalog.mjs ../stage-assets/dist/api
node scripts/check-3d.mjs ../stage-assets/dist/api/v1
node scripts/check-tours.mjs ../stage-assets/dist
```

Inspect the saved JSON, standalone HTML and screenshots in `test-results/catalog/` and `test-results/scene-editor/`.

For interactive use after publication, run `node node_modules/vite/bin/vite.js preview --outDir dist-playground --base /stage-engine/ --host 127.0.0.1 --port 4190 --strictPort` and visit `http://127.0.0.1:4190/stage-engine/`.

## Search, filter and group projects

In **Project → Examples**, use the type selector to switch between Vue and Stage 3D on 3D-enabled sites. Combine it with a tag or search for a title, ID, category or tag in English or Spanish. Search ignores accents. Clear a filter by selecting its first option. The counts follow the current filters.

The v2 publisher can supply `dimensions` (canvas width and height) and `tags` (stable ID and English and Spanish labels). The menu highlights the selected tag or a less common one on each card. These hints come from the directory, so filtering requires no project downloads. Their absence leaves the project accessible by title or ID. Validating files, paths and hashes remains mandatory.

Deploy the updated Stage Assets v2 directory before Studio to show all filters immediately. Cached versions of either manifest can omit both fields. A malformed display field is ignored independently. If the tour directory is unavailable, retry from the menu to restore the complete list.

## Editable 3D sequences

The optional `sequences` array in `api/v2/tours.json` adds Stage 3D rows with `format: "sequence-v1"`. Older clients ignore the array. A sequence uses the same ID, title, description, duration, thumbnail, gzip and SHA-256 fields as other 3D entries. Its recipe and WebP live under `api/v2/`. The thumbnail can be displayed before the recipe is downloaded.

A recipe contains `version: 1`, a six-digit hex `background` and two to eight ordered `chapters`. Each chapter carries an existing, complete v1 scene row as `project`, including the supplement's attribution and outdoor settings. It also carries a camera `shots` array and integer `duration`, `fadeIn` and `fadeOut` values in milliseconds. Scene IDs must be distinct. All chapters share dimensions and credits. The visible window may trim a source but cannot extend it. Its camera replaces the original camera keys. Fades use ordinary layer opacity motions over the document background.

On selection the editor checks the recipe and budgets, then downloads and verifies only those source scenes, in order. All data is needed for editing and offline exports. The player mounts each chapter as it enters the sequence. The recipe is limited to 256 KiB decoded. The entire selection must fit 12 MiB compressed and 32 MiB decoded. The sum of compressed source sizes is `assetBytes`. Every scene goes through the shipped 3D adapter and native validator. Recipes cannot supply components, URLs to download, nested sequences or custom shaders.

Open a chapter in Layers and choose **3D** to edit its models and camera. Return to **2D** for the full sequence and opacity tracks. Both the saved JSON and standalone HTML include all scene data.

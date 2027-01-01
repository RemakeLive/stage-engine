# Stage Engine

Build animations, live overlays and presentations from Vue components. Arrange layers on a timeline, trigger scenes with data and export a single HTML file that plays offline.

**[Open the playground](https://remakelive.github.io/stage-engine/)** · [Getting started](docs/start.md) · [Examples](docs/examples.md) · [Documentation](#documentation) · [Roadmap](ROADMAP.md)

| [<img alt="Lanterns over the lake at night" src="https://remakelive.github.io/stage-assets/api/v2/yoru.jpg" width="300">](https://remakelive.github.io/stage-engine/#yoru) | [<img alt="The coastal avenue and its shops" src="https://remakelive.github.io/stage-assets/assets/costa-paseo.webp" width="300">](docs/costa.md) | [<img alt="Cherry trees by the garden bridge" src="https://raw.githubusercontent.com/RemakeLive/stage-assets/f31084e00baa996dcb8fdac1379d8c80004a59ad/public/assets/hanami-year.webp" width="300">](docs/hanami.md) |
| :--- | :--- | :--- |
| **[Yoru](https://remakelive.github.io/stage-engine/#yoru)** · Animate a lantern festival in WebGL. | **[Costa](docs/costa.md)** · Assemble the city street at Paseo del Sol. | **[Hanami](docs/hanami.md)** · Change seasons and detach blossoms from a cherry tree. |

**Alpha.** Start with a blank project or choose **Project → Examples** for a Vue scene. On sites with **Project → Stage 3D**, try [Costa](https://remakelive.github.io/stage-engine/stage-3d/?project=costa), [Hanami](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami) or [Hanami Pond](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami-pond). Stage fetches examples and reusable blocks from the [Stage Assets catalog](docs/project-api.md) on demand. Open them online, then save JSON for editing or export HTML for offline playback.

## Quick start

**In your browser** · [Open Yoru](https://remakelive.github.io/stage-engine/#yoru), pause at **13.5 s** and select **Code → Yoru.vue**. Change `lanterns` from `108` to `12` and choose **Apply**. Save JSON to keep editing or choose **Export HTML** to share the result. [Download both projects](https://remakelive.github.io/stage-engine/yoru.html) or [watch the 32-second demo](https://x.com/1426879923910742017/status/2137315066445763045).

**In your application** · Install the published library and its Vue peer with Bun and Node 22 or later.

```sh
bun add https://github.com/RemakeLive/stage-engine/releases/download/stage-engine-v0.1.1/remakelive-stage-engine-0.1.1.tgz vue@3.5.48
```

[Run the first scene](docs/api.md#compile-a-first-scene) to turn a Vue template into `hello.html`. [Vize](https://github.com/ubugeeei-prod/vize) compiles components and [WindRust](https://github.com/RemakeLive/windrust) generates utility CSS. You can ship the compiled bundle and player without either compiler.

## Try a project

<a name="one-model-three-uses"></a>

| Project | What to try |
| --- | --- |
| <a name="engine-build"></a>[Engine build](docs/examples.md#engine-build) | Watch the assembly in the [standalone motor](https://remakelive.github.io/stage-engine/engine.html). |
| <a name="volcano-soundscape-misti"></a>[Misti](docs/examples.md#misti) | Trigger an earthquake over a looping volcano. |
| <a name="collision-driven-example-resonancia"></a>[Resonancia](docs/examples.md#resonancia) | Isolate the sound of each collision. |
| [Tribuna Sur](docs/examples.md#tribuna-sur) | Send a goal or a live chat message from your app. |
| [Línea 4](https://remakelive.github.io/stage-engine/#presentation) | Step through an interactive transit presentation. |

[Compare the three scene types](docs/api.md#one-model-three-uses) or [publish a new example](docs/project-api.md#publish-a-new-example) without rebuilding the editor.

## Documentation

The guides cover current source. The [API guide](docs/api.md) identifies differences from the published archive. The local CLI on main renders PNG, MP4 and WebM with Chromium and FFmpeg. The hosted editor has no video encoder or footage trimming.

| Task | Guide |
| --- | --- |
| Edit a project | [Timeline and code](docs/editor.md) · <a name="scene-audio"></a>[Scene audio](docs/audio.md) |
| Build a component | <a name="components"></a>[Vue components](docs/components.md) · <a name="motions"></a>[Motions](docs/components.md#motions) · [Tracks and markers](docs/component-tracks.md) |
| Expose editable properties | <a name="typed-layer-and-object-controls"></a>[Typed controls](docs/components.md#typed-layer-and-object-controls) · <a name="selecting-objects-inside-a-layer"></a>[Object picking](docs/components.md#selecting-objects-inside-a-layer) |
| Adapt a design | <a name="layouts-by-canvas-size"></a>[Canvas sizes](docs/layouts.md) · <a name="groups-and-stacks"></a>[Groups and stacks](docs/layouts.md#groups-and-stacks) · <a name="reusable-control-variants"></a>[Variants](docs/layouts.md#reusable-control-variants) |
| Compile and play | <a name="entry-points"></a>[API entry points](docs/api.md#choose-an-entry-point) · <a name="native-apis"></a>[Native browser APIs](docs/components.md#native-apis) |
| Automate edits | <a name="control-it-from-another-program"></a>[CLI, HTTP and MCP](docs/cli.md) · [Signals and Studio integration](docs/integrations.md) |
| Embed the editor | <a name="embed-an-independent-project"></a>[Host protocol and persistence](docs/integrations.md#embed-the-editor) |
| Export a project | [Offline HTML](docs/export.md) · <a name="export-png-frames-from-the-local-editor"></a>[PNG sequence](docs/export.md#export-png-frames-from-the-local-editor) · <a name="wait-for-a-rendered-frame"></a>[Frame readiness](docs/export.md#wait-for-a-frame) · <a name="encode-a-local-video"></a>[Video](docs/export.md#encode-a-local-video) |
| Stage 3D showreel | [Procedural life, storm, gaze and physics](docs/showreel-runtime.md) · [GLB clips](docs/model-animation.md) · [Outdoors](docs/outdoors.md) |

## Development

[Contribute](docs/contributing.md) · <a name="claim-an-issue"></a>[Claim an issue](docs/contributing.md#claim-an-issue) · <a name="build-the-handbook"></a>[Build the VizePress handbook](docs/contributing.md#build-the-handbook) · <a name="measure-placement-latency"></a>[Measure placement latency](docs/performance-playback.md#measure-placement-latency)

From a [source checkout](https://github.com/RemakeLive/stage-engine), run `bun ci` and `bun run dev`. Open `http://localhost:4180/`. The editor and the handbook build separately.

[MIT License](LICENSE)

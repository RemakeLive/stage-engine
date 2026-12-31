# Stage Engine

A library for animations, overlays and presentations made with Vue components. You describe scenes in JSON, [Vize](https://github.com/ubugeeei-prod/vize) and [WindRust](https://github.com/RemakeLive/windrust) compile the components with WebAssembly, and a player displays the result.

The core has no knowledge of any event source. RemakeLive Studio support is an optional adapter. The playground is available in English and Spanish; authored documents and signal IDs are independent of the UI language.

**Status:** early-stage alpha. The editor composes timed Vue scenes and audio and exports standalone HTML. The local CLI on main also renders PNG frames and encodes MP4 or WebM with FFmpeg. The hosted editor has no video encoder or footage trimming.

[Browser playground](https://remakelive.github.io/stage-engine/) · [Getting started](docs/start.md) · [Examples gallery](docs/examples.md) · [Integration roadmap](ROADMAP.md)

**Handbook** · [Editor](docs/editor.md) · [API and compilation](docs/api.md) · [Component tracks](docs/component-tracks.md) · [Integrations](docs/integrations.md) · [Export](docs/export.md) · [Playback measurements](docs/performance-playback.md)

**Optional 3D** · [Build Stage Characters](docs/characters.md) to edit [Costa’s Paseo del Sol](docs/costa.md) or [Hanami’s seasonal cherry trees](docs/hanami.md). The 3D editor lives on an experimental branch. The guides identify the matching Stage Assets revisions.

**Yoru · A Night in Bloom** — [Watch the 32-second demo on X](https://x.com/1426879923910742017/status/2137315066445763045) or [reproduce the three Vue edits](examples/yoru/README.md) that turn a flat sun into a WebGL lantern festival.

## Quick start

Install the GitHub release archive with Vue. TypeScript 7 declarations and maps link all exported modules to the included source.

```sh
bun add https://github.com/RemakeLive/stage-engine/releases/download/stage-engine-v0.1.1/remakelive-stage-engine-0.1.1.tgz vue@3.5.48
```

```ts
import { enter, exit, type StageDocument } from '@remakelive/stage-engine'
import { createCompiler } from '@remakelive/stage-engine/compiler'
import { createPlayer } from '@remakelive/stage-engine/player'

const document: StageDocument = {
  version: 1, width: 1920, height: 1080,
  components: {
    notice: { source: '<script setup>defineProps(["name"])</script><template><h1 class="text-white">{{ name }}</h1></template>' },
  },
  scenes: [{
    id: 'notice', start: { signal: 'order.created' }, duration: 5000, overlap: 'queue',
    layers: [{
      id: 'notice', component: 'notice', justify: 'center', align: 'center',
      props: { name: { $from: 'customer.name', default: 'Someone' } },
      motions: [enter('rise'), exit('fade')],
    }],
  }],
}

const compiler = await createCompiler()
const player = await createPlayer(element, await compiler.compile(document))
player.signal('order.created', { customer: { name: 'Valeria' } })
```

## One model, three uses

| Use | How to describe it |
| --- | --- |
| Animation | `sequence` with scenes that have a `duration`. They form one timeline with `seek()`. |
| Overlay | Scenes with `start: { signal, where }`. `overlap` is `replace`, `queue`, `stack` or `ignore`. |
| Presentation | `sequence` with scenes without a `duration`. Motions with a numeric `at` wait for that step of `next()`. |

They can be combined: a presentation can display overlays while it is running.

## Scene audio

Add `audio` before compilation. For example, in the quick start:

```ts
import { synthesize } from '@remakelive/stage-engine'

const bell = synthesize(600, t => Math.sin(2 * Math.PI * 660 * t) * Math.exp(-8 * t))
document.scenes[0]!.audio = [
  { id: 'bell', src: bell, volume: 0.6, fadeIn: 5 },
  { id: 'bed', src: 'https://media.example.org/bed.mp3', start: 400,
    offset: 1000, loop: true, end: 4900, fadeOut: 500, volume: 0.3 },
]
const options = { audioOrigins: ['https://media.example.org'] }
const soundPlayer = await createPlayer(element, await compiler.compile(document), options)
button.onclick = () => soundPlayer.enableAudio()
soundPlayer.setVolume(0.8)
```

- Each scene run has its own mix. `start`, exclusive `end`, `offset` into the file, `fadeIn` and `fadeOut` use milliseconds. Loops restart at `offset`. `muted` silences a clip. Gains range from 0 to 1.
- `synthesize` generates up to 60 seconds of mono WAV from a function of seconds returning samples in [-1, 1]. The document stores the resulting data URL, not executable code.
- The host decodes clips using Web Audio after a user gesture. Playback follows the scene clock, including pause, seek and rate changes (which also change pitch). Late decodes join at the current position. Hidden tabs silence playback. This is frame-based synchronization, not sample-accurate scheduling.
- Remote clips require HTTPS, CORS, no redirects and explicit `audioOrigins` on the player or `exportHtml`. These origins are separate from the component iframe's `origins`. Use embedded audio for offline playback. In the playground, **Audio → Archivo / URL** embeds the file after decoding it (12 MiB per import); **Sonidos** generates effects. Large embedded projects may exceed browser storage; save a JSON copy.
- JSON/CLI: replace the scene's `audio` array via `update_scene`, or send `set_volume` with `{"volume":0.5}` for runtime gain. Neither unlocks autoplay. The exported HTML includes an activation button.

### Volcano soundscape: Misti

Open `/#webgl`, enable audio and press **Simular sismo**. The 26-second scene loops without rebuilding the terrain. Wind, chamber pulses, eruption and the timed tremor are independent tracks. Four more tracks score the title and altitude counter, the three diagram markers, the eruption caption and the return to the summit. Mute the first four for a narration with only the accents. The `quake` signal restarts a separate alert with two seismic arrivals, leaving the main timeline running. Magnitude controls the graph and camera, not the audio gain. These sounds are synthesized, not field recordings.

To expose a manual signal in a standalone export, pass `samples: [{ signal: 'quake', button: 'Simular sismo', data: { magnitude: 5.4 } }]` to `exportHtml`. Samples without `button` stay hidden. `#demo` still cycles automatically.

### Engine build

[Watch the motor](https://remakelive.github.io/stage-engine/engine.html) or [open its Vue source in Stage](https://remakelive.github.io/stage-engine/#engine). The 5.4 s cycle assembles twelve mechanisms, nine housing panels and thirty cooling fins. Pause at 1500 ms for the gear train, 2700 ms for the closed case or 4717 ms for the separated optics. The WebGL 2 component derives each pose from `onFrame`, so a seek works in either direction. Reduced motion shows the assembled motor.

The [Anime.js demo](https://animejs.com/editor) is the visual and timing reference. The example builds its meshes procedurally. It requires no external model, editor package or network connection in the exported HTML. Run `bun run build:playground` to generate `dist-playground/engine.html`.

### Collision-driven example: Resonancia

Open `/#impact` in the playground and activate audio. Five spheres rebound inside a 3D box. A fixed 2 ms simulation records ballistic segments and one event per impact. The Canvas 2D renderer projects those segments in perspective. Each sphere counts its own contacts; a sphere pair increments both counters but produces one event and one note. The score uses the first sphere’s counter for pitch, the closing speed for gain and the surface for timbre. Mute individual stems in Audio to isolate floor, walls (including ceiling) or pairs.

Edit initial positions, velocities or gravity in `examples/impact/physics.ts` and reload the example to regenerate both motion and audio. Change the scale or envelope in `examples/impact/score.ts`. The three WAVs are synthesized from the event list before playback, not triggered by the render loop. This keeps fast consecutive hits audible across skipped frames, loops and seeks. Exported JSON and HTML contain the baked performance, not a live physics solver.

## Motions

A motion animates any property of the layer (`target: 'root'`, the default) or of the elements with a matching `data-motion`.

```ts
{ target: 'word', at: 'start', delay: 200, duration: 700, spread: 300, ease: 'outExpo',
  properties: { y: [60, 0], opacity: [0, 1], '--glow': ['0px', '12px'] } }
```

- `at`: `start`, `end` (finishes with the layer) or a step number.
- Shortcuts: `x`, `y`, `z`, `rotate`, `rotateX`, `rotateY`, `skewX`, `skewY`, `scale`, `scaleX`, `scaleY`, `blur`, `draw` (SVG strokes) and `radial`. Any other name is a CSS property or variable.
- `ease`: names such as `outBack`, `cubic-bezier(…)`, `steps(n)` or `spring(bounce)`.
- `enter()`, `exit()` and `emphasize()` return ordinary motions.

## Components

Components can use `useLayer()` (time, duration, data, step), `onFrame()` and `useStage()` from `@remakelive/stage-engine/component`. CSS animations follow pause, seek and rate. Timers and other animation libraries keep their own clock unless you drive them from `onFrame()`.

### Typed layer and object controls

Declare optional `controls` next to a component's `source`. Keys match its Vue props. The editor reads the JSON declarations without running the SFC. Each layer inherits the defaults and saves its own overrides in `props`.

```ts
import type { PropertyControl } from '@remakelive/stage-engine'

const controls: Record<string, PropertyControl> = {
  camera: { type: 'number', label: 'Camera', group: 'View', default: 0, min: -180, max: 180, step: 1, unit: '°' },
  shellTint: { type: 'color', default: '#ffffff' },
  finish: { type: 'option', options: ['matte', 'gloss'], default: 'matte' },
  lit: { type: 'boolean', default: true },
}
```

Labels and groups are optional. Numbers accept optional limits and a positive step measured from `min` (or zero). Two limits enable the slider. Colors use `#RRGGBB` and options are distinct nonempty strings. Invalid declarations or overrides reject the edit. A signal value outside the declared type, range or options uses the linked fallback, then the component default.

Use the code icon beside a property to jump to its `defineProps` declaration in the current draft. For typed controls the shared default above the source editor belongs to the component's Stage metadata. Changing it immediately updates inheriting layers, including linked properties without their own fallback. It never rewrites the Vue source or applies pending drafts. Use `set_control_default {"id":"Motor","name":"spacing","value":1.2}` from the CLI. Computed keys, imported types and dynamic expressions stay editable by hand.

The editor keeps unapplied drafts in the current tab across reloads when browser storage is available. JSON and HTML exports use the applied document. If another tab saves a newer project, the tab with pending changes keeps a separate copy. Download that copy as JSON after applying its drafts to keep it after closing the tab.

When a CLI edit arrives during a Vue draft, Apply merges independent changes to the script, template and style of a simple single-file component. It asks before replacing a block changed on both sides. Changes to file structure, nested templates or repeated blocks require a whole-file decision.

Set the optional `object` on a control to a stable `data-stage-object`, `data-motion` or `useObjectPicker` ID. Selecting that object brings its controls above the layer fields. The Objects section also lets you reset hidden parts. Prop names remain unique across the component and values stay on the layer. In **Engine build**, pause at 4717 ms and select **Lente**. Run `get_controls {"scene":"engine","layer":"motor","object":"lens"}` to inspect its axial offset. Try `set_control {"scene":"engine","layer":"motor","object":"lens","name":"lensOffset","value":0.5}`. An explicit object guards against editing a different part.

In **Engine build**, select **Motor** and adjust the camera, part spacing and shell tint while paused. `get_controls {"scene":"engine","layer":"motor"}` returns the declarations, effective values and saved overrides. `set_control {"scene":"engine","layer":"motor","name":"camera","value":30}` edits one instance. On a linked prop it edits the fallback. Pass `null` to reset it while keeping `$from`. Use `update_layer` to explicitly replace a link. `set_component` accepts `controls` and preserves an existing declaration on source-only edits.

### Selecting objects inside a layer

Pause the [motor example](https://remakelive.github.io/stage-engine/#engine) at 4717 ms and click the bezel, lens or rotor. The outline, canvas, inspector and timeline share the same selection. **Alt + click** cycles overlapping hits within a layer. **Esc** goes to the parent and **Enter** returns to the child. The editor exposes the selected object's ID in `get_state().selection.object`. Placement handles still move the whole layer.

For HTML or SVG, mark an element with `data-stage-object="dial"` and optionally `data-stage-name="Dial"`. Nest markers to declare parents. The editor also recognizes `data-motion` and selects the matching target for new motion presets. Repeated IDs form one group. Keep IDs stable and unique within a layer.

For Canvas 2D and WebGL, register a picker in the component's `<script setup>` and bind its ref to the canvas. Use backing pixels, measured from the top left, for both point queries and bounds. Return `null` for transparent pixels or a list of IDs in front-to-back order for overlapping hits.

```js
import { useTemplateRef } from 'vue'
import { useObjectPicker } from '@remakelive/stage-engine/component'

const canvas = useTemplateRef('surface')
useObjectPicker(canvas, {
  objects: () => [{ id: 'dial', name: 'Dial', bounds: { x: 40, y: 40, width: 80, height: 80 } }],
  pick: (x, y) => Math.hypot(x - 80, y - 80) <= 40 ? 'dial' : null,
})
```

An object can specify a `parent` ID. Return only objects present at the current time. The editor requests metadata on selection and when the preview settles. It hides bounds during playback. The motor stores group IDs in the shade channel of its existing depth-tested texture and reads just four texels per pointer query.

### Native APIs

A component is ordinary browser code: it can use WebGL2, Canvas 2D, Web Workers from a `blob:` URL, WebAssembly, `OfflineAudioContext`, `FontFace` or DOM events. `examples/webgl` uses most of them in a 3D scene. Three rules keep such a component exact:

- Draw from the `time` of `onFrame()`, not from a clock of your own. Pause, seek and rate then work without more code.
- Put `aria-busy="true"` on an element while something is loading. `capture` and the thumbnails wait for it.
- Release GPU resources in `onBeforeUnmount()` (for example by clearing canvas dimensions). Prefer that over `WEBGL_lose_context`, which Firefox logs as a console warning on every remount.

The isolated player has an opaque origin: there is no `localStorage`, cookies, camera or microphone, and it has network access only to the `origins` that you pass. `mountStage` has the permissions of your page.

To import other libraries, pass their source as an ES module: `compiler.compile(document, { modules: { animejs: source } })`.

The CLI also supplies the editor's local `animejs` module. Save NADIR as JSON, then run `stage-engine build stage.json nadir.html`. The exported file runs offline. Trigger its reward scene with `dispatchEvent(new CustomEvent('stage:signal', { detail: { name: 'gift', data: { name: 'Luna', gift: 'Rosa' } } }))`. Projects that don't import `animejs` omit the library entirely. For other external modules, use the compiler API above.

## Layouts by canvas size

Select a layer, choose a canvas format and open **Design → Position**. **Customize 1080 × 1920** makes placement edits local to that exact size. The other sizes keep the shared layout. Click a field chip to inherit that value again or **Reset** to remove the current layout. Changing the canvas size keeps the same layer IDs, components, signal bindings, animation and timing.

Version 1 documents can add an optional `layouts` map to any layer. For example, `"layouts": { "1080x1920": { "x": 48, "width": 984 } }` changes two values in portrait. Each entry inherits omitted fields from the layer. Supported fields are `x`, `y`, `width`, `height`, `scale`, `rotate`, `opacity`, `justify` and `align`. The player uses the document dimensions, independent of browser window size or zoom. Use `layoutFor(layer, document)` to inspect the resolved values in code.

```sh
stage-engine edit project.json update_document '{"changes":{"width":1080,"height":1920}}'
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","changes":{"x":48,"width":984}}'
stage-engine build project.json portrait.html
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","changes":{"x":null}}'
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","reset":true}'
```

An empty entry activates local editing. While it exists, `update_layer` writes placement fields to the current size. Other fields stay shared. Supplying a whole `layouts` map in `update_layer` replaces the map and applies accompanying placement fields to the base. Files without this map retain their original absolute coordinates. Older readers with strict validation require a newer engine to open files containing `layouts`.

### Groups and stacks

Select a layer and open **Design → Group layers**. Check the other layers in the preferred flow order. Free mode preserves the original boxes. Choose a row or column to pack their explicit sizes with a gap, padding and cross-axis alignment. The stack fits the layer boxes, including their scale. By default, text and font changes inside those boxes do not alter the flow. Hidden and timed layers keep their slots to avoid jumps. Anchors position the stack against the canvas and set the pivot for rotation and scale. In free mode the anchor is only a pivot.

Enable **Design → Fit to content** on a text layer to size it to its contents. The editor and exported HTML wrap at the authored width (or the canvas width) and reflow the stack when signal text changes or a font finishes loading. The option can be set per format. Turn it off to restore the fixed box and resize handles. Use fixed boxes for components drawn entirely with absolute positioning.

Set `fitContent: true` with `update_layer` to enable this behavior programmatically. Each scene instance keeps its own measurements. Until the first measurement, or in tools without a renderer, layout uses the authored dimensions. Measured sizes are never written to the project.

```sh
stage-engine edit project.json group_layers '{"scene":"main","group":"header","layers":["title","cta"]}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","changes":{"flow":"row","gap":24,"padding":48}}'
stage-engine edit project.json update_document '{"changes":{"width":1080,"height":1920}}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","local":true,"changes":{"flow":"column","reverse":true}}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","reset":true}'
stage-engine edit project.json ungroup_layers '{"scene":"main","group":"header"}'
```

The optional version 1 scene field `groups` contains disjoint lists of layer IDs. The layer array still defines paint order. Use `layoutScene(scene, document)` for final canvas coordinates. `update_layer` accepts canvas positions and converts them to free coordinates or fine stack offsets (`stackX`, `stackY`). Use the layer format toggle for local child edits and the separate group format toggle for local distribution. Ungrouping preserves the current and authored format poses. Grouped documents need a reader that supports groups.

### Reusable control variants

On a layer with typed controls, adjust its values and open **Design → Variants**. Enter a unique ID such as `closeup` and choose **Save and apply**. This moves the fixed control values into a reusable project preset, preserves signal links and leaves unrelated properties untouched. Other instances of the same component can select that preset. Their own overrides take priority. Reset an override to inherit from the preset again.

Use **Variant from signal** to read a preset ID from the payload that opens a scene. For example, `camera.shot` handles `{"camera":{"shot":"closeup"}}`. Unknown IDs and presets belonging to a different component fall back to the selected variant, then to the component defaults. Exported HTML uses the same lookup. The snapshot saves authored values and excludes live payloads.

```sh
stage-engine edit project.json save_variant '{"scene":"engine","layer":"motor","id":"closeup"}'
stage-engine edit project.json update_layer '{"scene":"engine","layer":"motor","changes":{"variant":{"$from":"camera.shot","default":"closeup"}}}'
stage-engine edit project.json update_layer '{"scene":"engine","layer":"motor","changes":{"variant":null}}'
stage-engine edit project.json remove_variant '{"id":"closeup"}'
```

Version 1 projects store presets in the optional `variants` array. Each entry contains a unique `id`, a `component` ID, and `values` keyed by declared control names. Removing a preset referenced by a fixed choice or fallback requires clearing that reference first.

## Entry points

| Import | Contents |
| --- | --- |
| `.` | Types, validation, motions and the scene director. No DOM. |
| `./compiler` | `createCompiler` and `createWorkerCompiler`. |
| `./compiler/worker` | Worker to use with `createWorkerCompiler(new Worker(…))`. |
| `./compiler/node` | `createNodeCompiler`. |
| `./player` | `createPlayer`, `mountStage` and `bindKeyboard`. |
| `./export` | `exportHtml`, for a single file that works offline. |
| `./tiktools` | `importTikTools` and `connectTikTools`. Pass an `OverlaySource` from [the SDK](https://github.com/RemakeLive/remakelive-studio-plugin-sdk/tree/overlay-sdk-v0.2.0/overlay-sdk) or use the default WebView listener. Call the returned disposer when unmounting. |

`createPlayer` runs the components in a sandboxed iframe without network access; `origins` allows specific ones. `mountStage` runs them **in your page with its permissions**, so use it only with code you trust.

The compilers weigh about 35 MB uncompressed (10 MB with gzip). Compile once and distribute the bundle: the player does not load them.

In an exported file, send signals with `dispatchEvent(new CustomEvent('stage:signal', { detail: { name, data } }))`.

## Control it from another program

Every change to a document is a command: `{ "name": "add_layer", "args": { … } }`. The same commands are available in four ways.

| From | How |
| --- | --- |
| Your code | `editDocument(document, name, args)` from `@remakelive/stage-engine/control` returns the new document |
| A terminal | `stage-engine edit file.json add_layer '{…}'`, `stage-engine build file.json out.html` |
| Another process | `stage-engine pipe` reads one JSON request per line and answers one JSON line |
| The open editor | `POST http://localhost:4180/control` with the command, or an array of commands |

`stage-engine commands` lists the commands with their JSON schemas. `stage-engine call seek '{"time":500}'` runs one in the open editor. The editor also has commands that need a player or its library, such as `play`, `seek`, `send_signal`, `add_block` and `capture` (which needs `npx playwright install chromium`); `GET /control` lists them all. An invalid change returns an error and leaves the document as it was.

Use `stage-engine pipe project.json` for local edits or `stage-engine pipe --url http://localhost:4180/control` for a running editor. The CLI rejects a file and a URL together. Pass `-` for the JSON argument of `edit` or `call` to read UTF-8 from stdin.

A file pipe checks the file's contents before each write. If another tool has changed or deleted it, the command returns a conflict. Send `{"name":"get_document"}` to reload the current file, review the change and retry. Restore a missing or invalid file before reloading. Keep writers sequential because this check does not lock the file.

Use `stage-engine call get_document '{"sources":true}' > project.json` to save a complete project including embedded assets. Without `sources`, the editor returns a compact outline. Arrays run in order and stop at the first error; previous changes remain applied. When several tabs are connected, the last connected tab receives commands.

`/mcp` is an optional adapter that offers the same commands to MCP clients.

### Export PNG frames from the local editor

With the local editor open on a finite sequence or a single looping chapter (one cycle), run `stage-engine frames ./engine-frames '{"start":0,"end":5400,"fps":60,"width":1920}'`. Install Chromium with `npx playwright install chromium` if it is unavailable. The output directory must be new. Timestamps are milliseconds and the end is exclusive, so this example writes 324 images numbered from zero. When you omit options, the command captures the whole sequence at 60 fps and uses the project width, up to 1920 pixels. Press Ctrl+C to cancel and keep the files already written.

Each PNG is rendered at its Stage timestamp in a separate paused player. The sequence and scenes opened automatically share the same capture clock. Components can signal asynchronous drawing with `aria-busy="true"` until it finishes. Author procedural motion from the Stage clock and use fixed seeds when you need repeatable frames. The capture samples the sequence without replaying external signals, and exports image frames without audio. Use the local development or preview server to access the capture endpoint.

### Wait for a rendered frame

For a reproducible still in an isolated player or an exported HTML page, pause, seek, then wait for the frame to finish drawing.

```js
const controller = new AbortController()
stage.pause()
stage.seek(2700)
await stage.whenRendered({ timeout: 20000, signal: controller.signal })
```

Without arguments the wait times out after 20 seconds. Call `controller.abort()` to cancel early. A new player command can supersede a pending frame. The wait checks two animation frames, pending fonts, image decoding and elements marked `aria-busy="true"` within layer shadow roots. Use that attribute for asynchronous canvas work and clear it only after drawing. Failed image decoding and busy-layer timeouts identify the owning scene and layer. A normal `flush()` only acknowledges commands and leaves the render loop alone.

### Encode a local video

Install FFmpeg on `PATH` and run one of these commands against the local editor. The video command accepts the same range, frame rate and width as the PNG command.

```sh
stage-engine video ./motor.mp4 '{"fps":60,"width":978}'
stage-engine video ./overlay.webm '{"start":250,"end":2250,"fps":30,"audio":false}'
```

MP4 uses H.264 (`libx264`) with AAC and pads odd dimensions to even sizes. Use a solid project background for MP4. WebM uses VP9 (`libvpx-vp9`) with Opus and preserves transparency in players with alpha support. The video runs for the number of captured frames divided by the requested fps. Align the range to whole frames for an exact duration.

Audio defaults to embedded mono or stereo tracks from the sequence and scenes opened on load. The capture page mixes them at 48 kHz from the same project snapshot, including offsets, fades, mutes and loops. External audio requires embedding or `"audio":false`. The CLI streams PNGs to FFmpeg and uses temporary disk space next to the destination for PCM (192 kB per second) and the encoded file. It publishes the completed file with an exclusive hard link, so the filesystem must support hard links. Ctrl+C cancels the export. An existing file stays untouched. GitHub Pages and the standalone HTML include no encoder.

The server only controls the editor, on your machine. It has no authentication: do not expose the port to a network that you do not trust.

## Development

```sh
bun ci
bun run dev            # playground at http://localhost:4180
bun run typecheck
bun run test
bun run build && bun run test:package
bun run test:browser
```

### Build the handbook

The [VizePress release](https://github.com/RemakeLive/vizepress/releases/tag/v0.1.0-alpha.1) is pinned in a separate Bun package. Use Node 22.18+ and Bun 1.4.4. For docs alone, run these commands from the repository root.

```sh
cd docs
bun ci
bun run build
bun run preview
```

Open the printed URL with the path `/stage-engine/docs/`. Pages serves the handbook there after a main deployment. Source links above also work before deployment. Use `bun run dev` inside `docs/` for live editing. The original Markdown paths, README sections and editor fragments remain available.

To test the combined site, return to the repository root after the docs build. Run `bun ci`, `bun x --no-install playwright install --only-shell chromium`, `bun run build:playground`, then `node scripts/assemble-docs.mjs --check`. Always assemble last because the playground build clears its output.

### Embed an independent project

When the host already provides a project picker, use `index.html?embed=1&examples=0`
to hide the example gallery in the Project menu. File actions and shortcuts remain
available. The standalone editor always includes the gallery.

Run `node scripts/pack-studio.mjs` to build the static studio archive for a web host.
Serve its contents together, with anonymous CORS for modules, fonts and WebAssembly.
Load `index.html?embed=1` in a fresh `sandbox="allow-scripts allow-downloads"` iframe per project.
The studio uses `allow-downloads` for Save as JSON (including Ctrl/Cmd+S) and Export HTML.
Omit it if the host intentionally blocks file downloads. The studio can request a download
but cannot confirm that the browser saved the file. Keep the studio origin opaque.
The nested player only has `allow-scripts`.

On frame load, transfer a MessagePort to its content window.

```js
const channel = new MessageChannel()
channel.port1.onmessage = ({ data }) => {
  if (data.type === 'project') console.log(data.document.name, data.component)
}
frame.contentWindow.postMessage({
  type: 'stage:project:v1', example: 'overlay', locale: 'es',
}, '*', [channel.port2])
```

Pass a Stage `document` instead of an example to restore a draft. The private port
reports each compiled document, selected component and `selection` (scene
and layer IDs). Pass the selection alongside the document on reattachment.
Missing IDs fall back to the available scene or layer. Keep it outside the
exported document.

Send `{ type: 'test' }`
to preview the selected scene or `{ type: 'signal', name: 'follow', data: { name: 'Luna' } }`
to drive a signal. To mirror a test on another player, send
`{ type: 'test', mirror: true }`. A successful preview replies on the same
private port with `{ type: 'preview', scene, data }` for the selected scene.
The data is the current sample, which can contain prior signal values. Treat
it as private project data. A superseded preview may have no reply.

The host owns persistence and listener lifetime. Close the port
and remove the frame on disposal. Embedded projects skip browser storage and
the development control server. Scripts run in the player's separate sandbox.

## Claim an issue

On an open, unassigned issue, post a new comment containing only `/claim`.
Check the Assignees field before starting work. The workflow assigns the person
who commented, skips pull requests and leaves existing assignments intact.

### Measure placement latency

Serve a production build with `bun run build:playground && bun x --no-install vite preview --config playground/vite.config.ts --port 4261`. In a second terminal run `node scripts/measure-placement.mjs http://localhost:4261/ 100 12 > drag.json`. The last two arguments specify the zoom relative to fit (50, 100 or 150 percent) and the measured gesture count per playback state. Set `SWIFTSHADER=1` to enable Chromium's software fallback and check the reported renderer before comparing machines.

The script opens Engine build in fresh browser contexts, seeks to 2700 ms and moves the selected layer by ±48 × 20 CSS pixels in eight steps with snapping disabled. After two warmups it records each trial and reports median and p95 from the event timestamp of the first pressed pointer move to iframe placement (`applyMs`), through two subsequent animation callbacks (`paintMs`), and release to player acknowledgment (`confirmMs`). Two callbacks bracket a paint opportunity, not physical display latency. `missed60Hz` estimates missed host callback slots relative to 60 Hz during each drag. The script also counts preview messages and fails on canvas replacement or a WASM request.

`allPaintMs` covers every move in trials with exactly one placement per pointer event. Its sample count excludes coalesced trials because their intermediate placements cannot be reliably matched to individual input events. These trials still contribute to the first-move and release statistics.

For the compositor trace, use `presentationMs`. The script marks the pointer event timestamp and the first iframe animation callback after each preview. It pairs that callback with a fully presented Chromium main-frame commit and measures through compositor presentation. This estimates when the placement reached the compositor, not the monitor. Check `samples` against `expected` before comparing runs. Coalesced trials and unmatched frames do not contribute. The raw durations are in `presentation`.

On Windows, set `STAGE_D3D11=1` to request hardware acceleration through ANGLE. Check the reported renderer. `SWIFTSHADER=1` takes precedence. Set `CHROMIUM_EXECUTABLE_PATH` to use a local Chromium build.

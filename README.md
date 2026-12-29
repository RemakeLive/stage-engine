# Stage Engine

A library for animations, overlays and presentations made with Vue components. You describe scenes in JSON, [Vize](https://www.npmjs.com/package/@vizejs/wasm) and [WindRust](https://github.com/RemakeLive/windrust) compile the components with WebAssembly, and a player displays the result.

The core has no knowledge of any event source. RemakeLive Studio support is an optional adapter. The playground is available in English and Spanish; authored documents and signal IDs are independent of the UI language.

**Status:** early-stage alpha. The editor composes timed Vue scenes and audio and exports standalone HTML. It is not yet a conventional video editor with video import, media trimming, and MP4/WebM export.

[Browser playground](https://remakelive.github.io/stage-engine/) · [Integration roadmap](ROADMAP.md)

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
- Shortcuts: `x`, `y`, `z`, `rotate`, `rotateX`, `rotateY`, `rotateZ`, `skewX`, `skewY`, `scale`, `scaleX`, `scaleY`, `blur`, `draw` (SVG strokes) and `radial`. Any other name is a CSS property or variable.
- `ease`: names such as `outBack`, `cubic-bezier(…)`, `steps(n)` or `spring(bounce)`.
- `enter()`, `exit()` and `emphasize()` return ordinary motions.

### Motion workspace

Open **Project → Engine build** or `/#engine` on desktop. The example starts paused at 4717 ms. Use the project bar to open files, the timeline to select a track, the diamond next to a value to insert a stop, and the ruler to scrub. Drag either edge of a bar to trim it. The magnet snaps to 50 ms intervals. The lower right slider zooms the timeline. Click **Cover** or **Teardown** to jump to the corresponding cue.

Press Escape or use the red window control to return to the standard workspace. The **Motion editor** button in the standard toolbar opens this layout for any project. At 900 px and below the editor switches to the mobile layout. Both views share a player, history and selection.

This example animates four projected SVG parts and a camera target. Its `props.tracks` and `props.markers` provide optional names, colours, ordering and cues. The six read-only reference values in the camera inspector (`loopDelay`, `reversed`, `autoplay`, `playbackEase`, `frameRate` and `composition`) are metadata. They do not change playback.

### Edit a motion in the studio

Open **Project → Rotor 04** (or `/#kinetic` in the playground). Four instances of the same SVG component separate and reassemble over eight seconds. The selected drive gear has independent X and Y tracks on its layer and a rotation track on its inner wheel. Pause and drag the gear to change its base position. Click a diamond to seek to a stop and inspect its value, then drag an interior diamond or use the left and right arrows to change its timing. Undo and redo work for both operations.

Open **Animations** in the sidebar to filter by layer, target or property. Picking a result reveals the matching motion. Use the arrows in **Target** to visit keyframes or expand the list to see all values. Drag a number's chevrons vertically to adjust it and hold Shift for larger steps. The eye in the canvas toolbar hides the selection handles without changing the export.

On timed sequences and looping scenes, enter a time in milliseconds and set the in and out points with `[` and `]` in the playback bar. Enable repeat to preview that interval. The return happens on a player update, so the loop boundary is frame-dependent. The interval stays out of undo history and exported HTML.

The timeline shows the first cycle for motions with a known start and positive duration. The motion bar includes repeats and stagger. Step triggers and exits without a known end have no fixed position for keyframes. Rotor uses projected SVG shapes. Camera depth, lighting and 3D object picking would require a 3D scene integration. Motion controls edit the Stage document. They do not rewrite JavaScript calls inside a component.

Fold the selected scene to manage layers from the timeline. Drag the borders of the sidebar, inspector and timeline to resize them. A focused separator also accepts arrow keys (Shift for larger steps). Double-click or press Enter to reset it. Sizes are stored locally, with separate widths for code and design.

## Components

Components can use `useLayer()` (time, duration, data, step), `onFrame()` and `useStage()` from `@remakelive/stage-engine/component`. CSS animations follow pause, seek and rate. Timers and other animation libraries keep their own clock unless you drive them from `onFrame()`.

### Native APIs

A component is ordinary browser code: it can use WebGL2, Canvas 2D, Web Workers from a `blob:` URL, WebAssembly, `OfflineAudioContext`, `FontFace` or DOM events. `examples/webgl` uses most of them in a 3D scene. Three rules keep such a component exact:

- Draw from the `time` of `onFrame()`, not from a clock of your own. Pause, seek and rate then work without more code.
- Put `aria-busy="true"` on an element while something is loading. `capture` and the thumbnails wait for it.
- Release GPU resources in `onBeforeUnmount()` (for example by clearing canvas dimensions). Prefer that over `WEBGL_lose_context`, which Firefox logs as a console warning on every remount.

The isolated player has an opaque origin: there is no `localStorage`, cookies, camera or microphone, and it has network access only to the `origins` that you pass. `mountStage` has the permissions of your page.

To import other libraries, pass their source as an ES module: `compiler.compile(document, { modules: { animejs: source } })`.

## Entry points

| Import | Contents |
| --- | --- |
| `.` | Types, validation, motions and the scene director. No DOM. |
| `./compiler` | `createCompiler` and `createWorkerCompiler`. |
| `./compiler/worker` | Worker to use with `createWorkerCompiler(new Worker(…))`. |
| `./compiler/node` | `createNodeCompiler`. |
| `./player` | `createPlayer`, `mountStage` and `bindKeyboard`. |
| `./export` | `exportHtml`, for a single file that works offline. |
| `./tiktools` | `importTikTools` and `connectTikTools`. Pass an `OverlaySource` from [the SDK](https://github.com/RemakeLive/remakelive-studio-plugin-sdk/tree/overlay-sdk-v0.1.2/overlay-sdk) or use the default WebView listener. Call the returned disposer when unmounting. |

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

Use `stage-engine call get_document '{"sources":true}' > project.json` to save a complete project including embedded assets. Without `sources`, the editor returns a compact outline. Arrays run in order and stop at the first error; previous changes remain applied. When several tabs are connected, the last connected tab receives commands.

`/mcp` is an optional adapter that offers the same commands to MCP clients.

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

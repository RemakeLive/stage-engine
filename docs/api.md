# API and compilation

## Compile a first scene

For the published library, install the [0.1.1 archive](https://github.com/RemakeLive/stage-engine/releases/download/stage-engine-v0.1.1/remakelive-stage-engine-0.1.1.tgz) and its matching Vue peer.

```sh
bun add https://github.com/RemakeLive/stage-engine/releases/download/stage-engine-v0.1.1/remakelive-stage-engine-0.1.1.tgz vue@3.5.48
```

Save this as `build.mjs`. Run `node build.mjs` and open `hello.html`. The input contains Vue source. Vize compiles it and WindRust generates the utility CSS. The standalone player embeds the compiled bundle.

```js
import { writeFile } from 'node:fs/promises'
import { createNodeCompiler } from '@remakelive/stage-engine/compiler/node'
import { exportHtml } from '@remakelive/stage-engine/export'

const project = {
  version: 1, width: 1280, height: 720, background: '#133532',
  components: {
    Welcome: { source: '<template><h1 class="text-white text-6xl">Hello, Stage</h1></template>' },
  },
  scenes: [{
    id: 'intro', duration: 4000,
    layers: [{ id: 'title', component: 'Welcome', justify: 'center', align: 'center' }],
  }],
  sequence: { scenes: ['intro'], loop: true },
}

const compiler = await createNodeCompiler()
const bundle = await compiler.compile(project)
await writeFile('hello.html', exportHtml(bundle))
```

## Play in a browser

In a bundled browser app, use the same `project` object and an element such as `<div id="stage"></div>` with a visible size.

```js
import { createCompiler } from '@remakelive/stage-engine/compiler'
import { createPlayer } from '@remakelive/stage-engine/player'

const compiler = await createCompiler()
const player = await createPlayer(document.querySelector('#stage'), await compiler.compile(project))
player.pause()
player.seek(1500)
player.play()
// Call player.dispose() when the containing view unmounts.
```

The browser compiler needs a bundler that serves the compiler WASM files. When a server can compile ahead of time, distribute the bundle and load only the player. The current [source API](https://github.com/RemakeLive/stage-engine/blob/main/package.json) may have additions since the release.

## Choose an entry point

All paths below extend `@remakelive/stage-engine`.

| Import | Purpose |
| --- | --- |
| Package root | Document types, validation, motion helpers and director |
| `/component` | `useLayer` and `onFrame` inside an authored component |
| `/compiler` and `/compiler/worker` | Browser compilation and worker entry for `createWorkerCompiler` |
| `/compiler/node` | Build with `createNodeCompiler` in Node |
| `/player` | `createPlayer`, `mountStage` and `bindKeyboard` |
| `/export` | Convert a compiled bundle to HTML |
| `/control` and `/tiktools` | [Edit documents and adapt signals](./integrations.md) |

Use `createPlayer` to isolate components in a sandboxed iframe. Keep network access disabled unless you need explicit `origins`. Use `mountStage` only with trusted code because it executes in the host page. Audio has a separate `audioOrigins` list.

## Animate from the Stage clock

Sample time in `onFrame` so a seek, loop or pause gives the same pose. For a canvas that draws asynchronously, keep `aria-busy="true"` during the draw and clear it when the canvas is ready. [Component tracks](./component-tracks.md) shows how to sample a staggered channel with `useLayer()`.

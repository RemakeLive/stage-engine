# Integrations

## Trigger a scene

Open [Tribuna Sur](https://remakelive.github.io/stage-engine/#overlay) and test `follow` in **Signals**. This is the equivalent call on a player loaded with that project.

```js
player.signal('follow', { name: 'Luna' })
```

A matching scene uses `start: { signal: 'follow' }`. Bind a text prop with `{ $from: 'name', default: 'Guest' }`. The scene’s `overlap` policy can replace, queue, stack or ignore a second event. Keep the original signal ID when translating the UI.

For standalone HTML, dispatch the event in the exported page after `stage:ready`.

```js
dispatchEvent(new CustomEvent('stage:signal', {
  detail: { name: 'follow', data: { name: 'Luna' } },
}))
```

## Control a local editor

In a [source checkout](./start.md#run-from-source), run `bun run build` and start `bun run dev`. Open one tab at `http://localhost:4180/#engine` and wait for the first preview to appear. From another terminal in the same checkout run these commands.

```sh
node dist/cli.js commands
node dist/cli.js call seek '{"time":2700}'
node dist/cli.js call get_document '{"sources":true}' > motor.json
node dist/cli.js build motor.json motor.html
```

Include `sources` for an editable project with assets. Omitting it gives a compact outline. Keep the unauthenticated development server on a trusted local interface. The bridge targets the last connected tab.

| Interface | Use it for |
| --- | --- |
| `editDocument(document, name, args)` from `/control` | Transform a document in memory |
| `node dist/cli.js pipe motor.json` | Send one JSON command per line to a file |
| `POST /control` on the local server | Send one command or an ordered array to the editor |
| `/mcp` on the local server | Expose commands to an MCP client |

A command array stops at the first error and keeps earlier edits. See the [command reference](https://github.com/RemakeLive/stage-engine/blob/main/README.md#control-it-from-another-program) for file conflicts, error handling and examples.

## Connect RemakeLive Studio

The optional [TikTools adapter](https://github.com/RemakeLive/stage-engine/blob/main/src/adapters/tiktools.ts) imports version 1 overlays. Call `importTikTools(project)` before compilation. After mounting the player, pass an `OverlaySource` from the [overlay SDK](https://github.com/RemakeLive/remakelive-studio-plugin-sdk/tree/overlay-sdk-v0.2.0/overlay-sdk) to `connectTikTools(player, source)`. Call the returned function when the view unmounts. Leaving out the source uses the WebView listener.

## Embed the editor

Run `node scripts/pack-studio.mjs` to package the editor. Serve its modules, fonts and WASM together with anonymous CORS. Open `index.html?embed=1&examples=0` in a fresh iframe per project when the host supplies a gallery.

Keep the frame sandboxed with `allow-scripts allow-downloads`. Transfer a dedicated MessagePort after load with the `stage:project:v1` message and a document or example ID. Persist the returned document and selection separately, close the port on disposal and treat sample payloads as private. See the [host handshake](https://github.com/RemakeLive/stage-engine/blob/main/README.md#embed-an-independent-project) and [editor bridge](https://github.com/RemakeLive/stage-engine/blob/main/playground/src/embed.ts).

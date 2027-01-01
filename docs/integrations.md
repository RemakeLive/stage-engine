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

Use the [CLI and HTTP guide](./cli.md#control-a-local-editor) to seek, save source-bearing JSON or connect an MCP client.

## Connect RemakeLive Studio

The optional [TikTools adapter](https://github.com/RemakeLive/stage-engine/blob/main/src/adapters/tiktools.ts) imports version 1 overlays. Call `importTikTools(project)` before compilation. After mounting the player, pass an `OverlaySource` from the [overlay SDK](https://github.com/RemakeLive/remakelive-studio-plugin-sdk/tree/overlay-sdk-v0.2.0/overlay-sdk) to `connectTikTools(player, source)`. Call the returned function when the view unmounts. Leaving out the source uses the WebView listener.

## Embed the editor

When the host already provides a project picker, use `index.html?embed=1&examples=0`
to hide the example gallery in the Project menu. File actions and shortcuts remain
available. The standalone editor always includes the gallery. An `example` in a host message is a [catalog ID](./project-api.md) and needs network access. Omit both `example` and `document` to start blank. An unknown ID produces an error on the private port.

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

See the [editor bridge source](https://github.com/RemakeLive/stage-engine/blob/main/playground/src/embed.ts) for message handling.

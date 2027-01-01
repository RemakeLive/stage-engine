# CLI and editor control

These examples use current source. The installed executable is `stage-engine`. From the repository root, use `node dist/cli.js` after building. See [export](./export.md#render-frames-or-video) for the Chromium and FFmpeg requirements.

## Control a local editor

In a [source checkout](./start.md#run-from-source), run `bun run build` and start `bun run dev`. Open one tab at `http://localhost:4180/#engine` and wait for the first preview to appear. From another terminal in the same checkout run these commands.

```sh
node dist/cli.js commands
node dist/cli.js call list_catalog
node dist/cli.js call seek '{"time":2700}'
node dist/cli.js call get_document '{"sources":true}' > motor.json
node dist/cli.js build motor.json motor.html
```

`stage-engine commands` currently prints descriptions in Spanish. The CLI has no locale option, and the editor’s **Language / Idioma** selector leaves these descriptions unchanged.

Use `list_catalog` to discover the current [project and block IDs](./project-api.md) and their metadata before calling `load_example` or `add_block`. These calls use the Stage Assets publisher.

The local server has no authentication. Keep it on a trusted local interface. The most recently connected editor tab receives commands.

## Command interfaces

Each document change uses a command such as `{ "name": "add_layer", "args": { … } }`. The same commands are available in four ways.

| From | How |
| --- | --- |
| Your code | `editDocument(document, name, args)` from `@remakelive/stage-engine/control` returns the new document |
| A terminal | `stage-engine edit file.json add_layer '{…}'`, `stage-engine build file.json out.html` |
| Another process | `stage-engine pipe` reads one JSON request per line and answers one JSON line |
| The open editor | `POST http://localhost:4180/control` with the command, or an array of commands |

`stage-engine commands` lists the commands with their JSON schemas. `stage-engine call seek '{"time":500}'` runs one in the open editor. The editor also has commands that need a player or its library, such as `play`, `seek`, `send_signal`, `add_block` and `capture` (which needs `npx playwright install chromium`). `GET /control` lists them all. An invalid change returns an error and leaves the document as it was.

Use `stage-engine pipe project.json` for local edits or `stage-engine pipe --url http://localhost:4180/control` for a running editor. The CLI rejects a file and a URL together. Pass `-` for the JSON argument of `edit` or `call` to read UTF-8 from stdin.

## File conflicts and batches

A file pipe checks the file's contents before each write. If another tool has changed or deleted it, the command returns a conflict. Send `{"name":"get_document"}` to reload the current file, review the change and retry. Restore a missing or invalid file before reloading. Keep writers sequential because this check does not lock the file.

Use `stage-engine call get_document '{"sources":true}' > project.json` to save a complete project including embedded assets. Without `sources`, the editor returns a compact outline. Arrays run in order and stop at the first error. Previous changes remain applied.

`/mcp` is an optional adapter that offers the same commands to MCP clients.

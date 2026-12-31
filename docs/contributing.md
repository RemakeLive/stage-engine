# Contributing

Start with a [source checkout](./start.md#run-from-source). Install Chromium with `bun x --no-install playwright install --only-shell chromium` after `bun ci`. The video tests require FFmpeg and FFprobe on PATH. Run the development server and checks in separate terminals.

## Development

```sh
bun ci
bun run dev            # playground at http://localhost:4180
bun run typecheck
bun run test
bun run build && bun run test:package
bun run test:browser
```

## Build the handbook

The [VizePress release](https://github.com/RemakeLive/vizepress/releases/tag/v0.1.0-alpha.1) is pinned in a separate Bun package. Use Node 22.18+ and Bun 1.4.4. For docs alone, run these commands from the repository root.

```sh
cd docs
bun ci
bun run build
bun run preview
```

Open the printed URL with the path `/stage-engine/docs/`. Pages serves the handbook there after a main deployment. Use `bun run dev` inside `docs/` for live editing. The README links directly to Markdown so the reference also works from a source checkout.

To test the combined site, return to the repository root after the docs build. Run `bun ci`, `bun x --no-install playwright install --only-shell chromium`, `bun run build:playground`, then `node scripts/assemble-docs.mjs --check`. Always assemble last because the playground build clears its output.

## Claim an issue

On an open, unassigned issue, post a new comment containing only `/claim`.
Check the Assignees field before starting work. The workflow assigns the person
who commented, skips pull requests and leaves existing assignments intact.

## Performance checks

Measure [motor playback](./performance-playback.md) or [layer placement latency](./performance-playback.md#measure-placement-latency) in a production build. Record the browser and renderer with the results.

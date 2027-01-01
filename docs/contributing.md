# Contributing

Start with a [source checkout](./start.md#run-from-source). Install Chromium with `bun x --no-install playwright install --only-shell chromium` after `bun ci`. The video tests require FFmpeg and FFprobe on PATH. Run the development server and checks in separate terminals.

## Development

```sh
bun ci
bun run dev            # playground at http://localhost:4180
bun run typecheck
bun run test
bun run build && bun run test:package
bun run setup:catalog-tests
bun run test:browser
```

The browser and handbook checks use the pinned Stage Assets examples. Run `bun run setup:catalog-tests` online to prepare test data in `.tmp/catalog`. The editor build does not include those files. For a new project, follow [Publish a new example](./project-api.md#publish-a-new-example).

## Build the handbook

The [VizePress release](https://github.com/RemakeLive/vizepress/releases/tag/v0.1.0-alpha.1) is pinned in a separate Bun package. Use Node 22.18+ and Bun 1.4.4. For docs alone, run these commands from the repository root.

```sh
cd docs
bun ci
bun run build
bun run preview
```

Open the printed URL with the path `/stage-engine/docs/`. Pages serves the handbook there after a main deployment. Use `bun run dev` inside `docs/` for live editing. The README links directly to Markdown so the reference also works from a source checkout.

To test the combined site, return to the repository root after the docs build. Assemble the docs last because the playground build clears its output.

```sh
bun ci
bun run setup:catalog-tests
bun x --no-install playwright install --only-shell chromium
bun run build:playground
node scripts/assemble-docs.mjs --check
```

## Claim an issue

On an open, unassigned issue, post a new comment containing only `/claim`.
Check the Assignees field before starting work. The workflow assigns the person
who commented, skips pull requests and leaves existing assignments intact.

Post `/unclaim` in a new comment to release your claim immediately.
Claims expire 48 hours after assignment. The next successful sweep (scheduled
every 15 minutes) releases expired claims unless an open PR links the issue
for closure. Comments and retries do not reset the clock. Manual assignments
and claims from before an issue was reopened are exempt from automatic release.

## Performance checks

Measure [motor playback](./performance-playback.md) or [layer placement latency](./performance-playback.md#measure-placement-latency) in a production build. Record the browser and renderer with the results.

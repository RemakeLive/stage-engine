# Motor playback measurements

Run a production build on an idle machine with access to the [Stage Assets catalog](./project-api.md). Serve it in one terminal and run the probe in another.

```sh
bun run build:playground
node node_modules/vite/bin/vite.js preview --config playground/vite.config.ts
# Second terminal
node scripts/measure-playback.mjs http://localhost:4180/ 5 > motor.json
```

The last argument counts fresh browser contexts in one headless Chromium process. Set `SWIFTSHADER=1` to allow software WebGL. Check the actual renderer in the JSON before comparing runs. Keep browser, host, GPU, viewport and server location constant. The probe reports the UTF-8 byte length of compact `get_document({ sources: true })` JSON, including Vue source. This is independent of network compression.

- **Open** runs from navigation start to the first Motor outline pass submitted to WebGL. The measurement includes fetching the project and compiling the Vue source. Browser launch is excluded. A fresh context clears page caches but the process and GPU can warm up.
- **Seek** runs from calling the editor's `seek` command until the isolated player acknowledges the update and the returned playhead matches the target. Each paused run primes at 500 ms, then visits 0, 1500, 2700, 4717 and 5400 ms. Two animation callbacks separate requests outside the timed interval.
- **Playback interval** measures the gap between successive outline draw submissions during approximately 5.4 seconds of playback from zero at normal speed. The probe relies on Motor issuing one `drawArrays` per frame. Revisit this hook if the rendering passes change. GPU completion, compositor presentation and display latency are outside these measurements.

JSON contains raw samples and pooled medians and nearest-rank p95s in milliseconds. The p95 for fewer than 20 samples is the maximum. Use more runs to characterize the tail.

## Local reference at `67a5671`

This older revision shipped a precompiled motor. Its opening time excludes the catalog and compiler work in the current editor.

Five contexts on loopback, Chromium 161.0.8219.4, viewport 1440 × 900, ANGLE Vulkan 1.3.0 with SwiftShader software rendering. The 978 × 557 Motor document was 45,901 bytes. The browser made zero WASM requests. These results describe one software renderer under local load. Hardware GPU timings require a separate run.

| Measurement | Samples | Median (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| Open | 5 | 395.7 | 443.6 |
| Seek | 25 | 3.6 | 7.2 |
| Playback interval | 413 | 63.3 | 102.8 |

## Measure placement latency

Serve a production build with `bun run build:playground && bun x --no-install vite preview --config playground/vite.config.ts --port 4261`. In a second terminal run `node scripts/measure-placement.mjs http://localhost:4261/ 100 12 > drag.json`. After the preview URL, pass zoom relative to fit (50, 100 or 150 percent), the measured gesture count per playback state and an optional project (`engine` by default or `yoru`). Set `SWIFTSHADER=1` to enable Chromium's software fallback and check the reported renderer before comparing machines.

For a local catalog, run `node scripts/setup-catalog-tests.mjs` first, then `STAGE_LOCAL_CATALOG=1 SWIFTSHADER=1 node scripts/measure-placement.mjs http://localhost:4261/ 50 12 yoru > yoru-50.json`. Repeat at 150 percent and with `engine`.

The script opens the project in fresh browser contexts, seeks to 2700 ms and moves the selected layer by ±48 × 20 CSS pixels in eight steps with snapping disabled. After two warmups it records each trial and reports median and p95 from the event timestamp of the first pressed pointer move to iframe placement (`applyMs`), through two subsequent animation callbacks (`paintMs`), and release to player acknowledgment (`confirmMs`). Two callbacks bracket a paint opportunity, not physical display latency. `missed60Hz` estimates missed host callback slots relative to 60 Hz during each drag. The script reports initial WASM requests separately (`openWasm`). It fails on context loss, canvas replacement, a player reload, missing or duplicate commits, compiler worker requests or WASM downloads during gestures.

`allPaintMs` covers every move in trials with exactly one placement per pointer event. Its sample count excludes coalesced trials because their intermediate placements cannot be reliably matched to individual input events. These trials still contribute to the first-move and release statistics.

For the compositor trace, use `presentationMs`. The script marks the pointer event timestamp and the first iframe animation callback after each preview. It pairs that callback with a fully presented Chromium main-frame commit and measures through compositor presentation. This estimates when the placement reached the compositor, not the monitor. Check `samples` against `expected` before comparing runs. Coalesced trials and unmatched frames do not contribute. The raw durations are in `presentation`.

On Windows, set `STAGE_D3D11=1` to request hardware acceleration through ANGLE. Check the reported renderer. `SWIFTSHADER=1` takes precedence. Set `CHROMIUM_EXECUTABLE_PATH` to use a local Chromium build.

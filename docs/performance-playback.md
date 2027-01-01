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

Use `stats.phasesMs` to locate the wait inside the matched samples. Each entry in `phases` splits one movement into consecutive intervals.

- `inputToPlacement` includes browser input queuing, Studio processing, cross-frame delivery and the synchronous placement handler.
- `placementToRaf` runs from the iframe message listener after the handler to its next animation callback.
- `rafToPresentation` runs from that callback through compositor presentation. It can include rendering, queuing and other main-thread work. It does not isolate GPU execution time.

The probe omits out-of-order boundaries from the phase breakdown, for example when raw input precedes a coalesced pointer event. Check both sample counts. Compare individual rows when investigating a stall. Adding independent percentiles may combine different movements.

On Windows, set `STAGE_D3D11=1` to request hardware acceleration through ANGLE. Check the reported renderer. `SWIFTSHADER=1` takes precedence. Set `CHROMIUM_EXECUTABLE_PATH` to use a local Chromium build.

### Physical GPU preflight

Before comparing against the two-frame target, use a physical display set to a fixed 60 Hz in the operating system. Record the display mode, GPU and driver. Use a full Chromium installation with hardware acceleration enabled and keep the window visible on that display. Set `STAGE_HEADED=1` and unset `SWIFTSHADER`. If only the headless shell is installed, point `CHROMIUM_EXECUTABLE_PATH` at the full browser.

Check WebGL and compositing on `chrome://gpu` in the same browser configuration. Run a short probe first and inspect `runs[].renderer` for both playback states. Confirm the expected hardware adapter. Exclude SwiftShader, llvmpipe, WARP, other software fallbacks and unknown adapters from the hardware result. A launch flag or a 60 Hz callback estimate alone cannot verify the device or refresh rate.

Repeat the 12-drag matrix for both projects at 50% and 150% with the same settings. Record browser version, viewport, actual renderer, matched samples, dropped reports and p95 alongside the 33.3 ms target. Keep software and hardware results separate.

## Count dropped frames

Each trial reports `framesByState` from Chromium's renderer pipeline between the first pressed move and the release event. The totals for each playback state are in `stats.framesByState`. Use `STATE_DROPPED` for dropped reports. Keep partially presented frames separate. A missing dropped key means zero only when the trace contains other pipeline reports. A report can cover multiple moves and one drag can include many frames.

Compare these counts with `missed60Hz` and `presentationMs`. The former estimates missing host animation callbacks. The latter covers only pointer moves matched to entirely presented frames. Neither value measures physical display scanout. Run one probe at a time and keep the JSON, browser, renderer, project, zoom, sample coverage and commit together.

## Studio acceptance matrix

Run the browser suites below with the [pinned catalog fixture](./contributing.md#development) and the production editor. File names are relative to `tests/browser/`. The local CLI requires the preview server's control bridge. The public Pages editor intentionally has no such bridge.

| Issue | Reproducible check | Evidence or remaining gate |
| --- | --- | --- |
| #16 | Follow the [Motor walkthrough](#motor-walkthrough) and inspect the same lens on the canvas, in the tree, inspector and motion track. | `motor-handoff.spec.ts`, `objects.spec.ts`, `motor-tracks.spec.ts` |
| #16 | Test English keyboard seeking, Spanish editing, invalid times, reduced motion, range wrap and portrait framing. Compare the reopened project with offline HTML at 0, 1500, 2700, 4717 and 5400 ms. | `motor-handoff.spec.ts`, `playback-range.spec.ts`, `engine.spec.ts`. Pixel equality covers the Motor canvas on one backend. |
| #16 | Check Yoru composition, Resonancia audio, Tribuna Sur signals and offline playback. | `yoru.spec.ts`, `impact.spec.ts`, `playground.spec.ts` |
| #17 | Coalesce input, commit the last point once and restore the preview on Escape, window blur or pointer cancellation. Restore overlapping instances with distinct measured heights. Reject stale scene picks. Exercise mouse, touch, Shift, Alt, guides and opposing rotated anchors. | `canvas-gestures.spec.ts`, `content-fit.spec.ts` |
| #17 | Preserve WebGL, audio, playhead and instance state on placement. Check undo and redo, and compile again for a structural source change. | `layer-placement.spec.ts`, `player-continuity.spec.ts`, [placement trace](#measure-placement-latency) |
| #23 | Change one instance and then a component default. Check the second instance, source and JSON. Keep unapplied drafts through selection, rename, history and reload. Dismiss and accept a real CLI conflict without losing independent edits. | `code-drafts.spec.ts`, `property-controls.spec.ts` |
| #23 | Retain the last good preview, report file and line/column, reject a retired compiler's delayed reply, reopen JSON and compare offline output. | `code-drafts.spec.ts`, `loading.spec.ts` |
| #23 | Check first and subsequent literal text and scoped CSS edits against structural compilation. Count opening downloads separately from editing. | Run `node scripts/measure-source-edits.mjs http://localhost:4261/ 5 .tmp/catalog/dist` against the same production preview. |
| #16, #17 | Ask an independent participant to repeat the workflow and measure a physical GPU at 60 Hz. | Manual gates. Automation and SwiftShader alone cannot establish these results. |

## Motor walkthrough

Ask someone who did not write the scene to perform the following task on both builds with the same browser, machine, viewport and catalog. Give them the desired result first. Record elapsed time, interactions, wrong turns and any moment they need help or open Code. Keep the steps below as an answer key.

1. Open **Engine build**. Click the underlined transport clock, enter **4717** in **Playhead (ms)** and press **Enter**. Select the front lens, **Lente**, on the canvas. With reduced motion the motor stays assembled, so use the object tree for identification.
2. Open the lens departure track. The stagger member is **11**. Change **Motion start** from **2700** to **2900** ms. The selected member's first diamond moves from **4400** to **4600** ms. This edits a shared track. Set **Curve** to `cubic-bezier(0.25,0.1,0.25,1)`.
3. Set the playback range to **4600–4900** ms, enable **Loop range**, play through a wrap and pause. Confirm that the lens remains selected. Undo and redo the curve change.
4. Choose the **1080 × 1920** canvas format. Inspect the framing. Save JSON, switch projects, reopen the downloaded file and export HTML. Disconnect networking and check the five times above. Use the same motion preference for both views.
5. For the hardware gate, run the placement trace on the designated 60 Hz machine at both zoom levels, paused and playing, on Motor and Yoru. Confirm the reported renderer is hardware accelerated. Report median, p95, matched samples, dropped reports and release cost. The initial target is p95 within two refresh intervals, approximately 33.3 ms. Investigate missing samples and retain failing rows.

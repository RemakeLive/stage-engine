# Motor playback measurements

Run a production build on an idle machine. Serve it in one terminal and run the probe in another.

```sh
bun run build:playground
node node_modules/vite/bin/vite.js preview --config playground/vite.config.ts
# Second terminal
node scripts/measure-playback.mjs http://localhost:4180/ 5 > motor.json
```

The last argument counts fresh browser contexts in one headless Chromium process. Set `SWIFTSHADER=1` to allow software WebGL. Check the actual renderer in the JSON before comparing runs. Keep browser, host, GPU, viewport and server location constant. The probe reports the UTF-8 byte length of compact `get_document({ sources: true })` JSON, including Vue source. This is independent of network compression.

- **Open** runs from navigation start to the first Motor outline pass submitted to WebGL. Browser launch is excluded. A fresh context clears page caches but the process and GPU can warm up.
- **Seek** runs from calling the editor's `seek` command until the isolated player acknowledges the update and the returned playhead matches the target. Each paused run primes at 500 ms, then visits 0, 1500, 2700, 4717 and 5400 ms. Two animation callbacks separate requests outside the timed interval.
- **Playback interval** measures the gap between successive outline draw submissions during approximately 5.4 seconds of playback from zero at normal speed. The probe relies on Motor issuing one `drawArrays` per frame. Revisit this hook if the rendering passes change. GPU completion, compositor presentation and display latency are outside these measurements.

JSON contains raw samples and pooled medians and nearest-rank p95s in milliseconds. The p95 for fewer than 20 samples is the maximum. Use more runs to characterize the tail.

## Local reference at `67a5671`

Five contexts on loopback, Chromium 161.0.8219.4, viewport 1440 × 900, ANGLE Vulkan 1.3.0 with SwiftShader software rendering. The 978 × 557 Motor document was 45,901 bytes. The browser made zero WASM requests. These results describe one software renderer under local load. Hardware GPU timings require a separate run.

| Measurement | Samples | Median (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| Open | 5 | 395.7 | 443.6 |
| Seek | 25 | 3.6 | 7.2 |
| Playback interval | 413 | 63.3 | 102.8 |

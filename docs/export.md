# Export

| Goal | Output | Where |
| --- | --- | --- |
| Continue editing | JSON with component source | Project → Save as JSON |
| Play in a browser | Standalone HTML | Export HTML |
| Inspect frames or composite later | PNG sequence | Local CLI and Chromium |
| Deliver a video | MP4 or WebM | Local CLI, Chromium and FFmpeg |

## Keep a portable project

After **Apply**, save the JSON. In [Stage 3D](./project-api.md) choose **Export Stage** to keep editing and **Export HTML** to play offline. The JSON needs the matching Characters adapter and module. The [experimental lab](./characters.md) also offers **Stage Studio → Export HTML**.

## Use a portrait scene in OBS

For a silent intermission screen, use one 1080 × 1920 scene with `start: 'load'`, `duration: null` and motion based on `useLayer().time`. For example, the phase `(layer.time % 12000) / 12000` repeats every twelve seconds. An indefinite scene alone does not repeat finite motions. Embed fonts and images. Remove audio tracks and sample buttons to avoid visible controls. For an overlay, omit the document background and any opaque full-frame layer.

1. Keep the editable JSON. Export HTML to a stable local path and check the file offline.
2. Duplicate a test scene in OBS. Add **Browser**, enable **Local file** and select the HTML. Set **Width** to 1080 and **Height** to 1920. Fit the source to a matching portrait canvas. The default transparent browser CSS works for overlays. Put a color source underneath to check alpha.
3. Start at 30 FPS. Leave page permissions at the minimum. A self-playing file needs no OBS controls, remote server or WebSocket. The exported player's local `stage:signal` event is separate from OBS scene activation.
4. For continuous playback leave **Shutdown source when not visible** and **Refresh browser source when scene becomes active** off. A hidden browser may throttle animation. Enable refresh to restart on scene activation, or shutdown to release resources while hidden. Reloading can delay the first frame.
5. Switch away and back twice. Check text, a complete loop, transparency and the first frame during the transition. Monitor rendering lag in OBS Stats before replacing an existing source. After re-exporting, refresh the browser source to load the new file.

The [OBS Browser Source reference](https://obsproject.com/kb/browser-source) describes the embedded Chromium browser and source settings. Test your OBS build separately. The Stage browser test covers offline loading, autoplay, viewport and reload in Chromium.

## Check HTML offline

1. Open [Yoru](https://remakelive.github.io/stage-engine/#yoru) and choose **Export HTML**. Disconnect networking in the browser and open the downloaded file.
2. Play and seek to 13.5 seconds. For a project with audio, enable it with a user gesture. Embedded fonts, textures and audio remain available offline.
3. To confirm that editing still works, open the saved **JSON** in the editor. The HTML is a player.

Remote audio requires an allowed HTTPS origin, CORS and a direct response without redirects. Embed it before offline export. An exported HTML file can still require browser features such as WebGL 2.

## Render frames or video

Use the [development server and CLI](./cli.md#control-a-local-editor) from current source. Select **Engine build** in the local editor. Install Chromium once. Install FFmpeg separately on PATH for video. Run the following from the repository root.

```sh
bun x --no-install playwright install chromium
node dist/cli.js frames ./motor-frames '{"start":0,"end":5400,"fps":30,"width":978}'
node dist/cli.js video ./motor.mp4 '{"start":0,"end":5400,"fps":30,"width":978}'
```

This captures 162 samples. A slow GPU increases processing time without changing the output duration. In the following commands, use `node dist/cli.js` for `stage-engine` when running from source.

## Export PNG frames from the local editor

With the local editor open on a finite sequence or a single looping chapter (one cycle), run `stage-engine frames ./engine-frames '{"start":0,"end":5400,"fps":60,"width":1920}'`. Install Chromium with `npx playwright install chromium` if it is unavailable. The output directory must be new. Timestamps are milliseconds and the end is exclusive, so this example writes 324 images numbered from zero. When you omit options, the command captures the whole sequence at 60 fps and uses the project width, up to 1920 pixels. Press Ctrl+C to cancel and keep the files already written.

Each PNG is rendered at its Stage timestamp in a separate paused player. The sequence and scenes opened automatically share the same capture clock. Components can signal asynchronous drawing with `aria-busy="true"` until it finishes. Author procedural motion from the Stage clock and use fixed seeds when you need repeatable frames. The capture samples the sequence without replaying external signals, and exports image frames without audio. Use the local development or preview server to access the capture endpoint.

## Wait for a frame

Use the current source build for `whenRendered()`. The published 0.1.1 archive lacks this method. See [playback measurements](./performance-playback.md) to compare interactive playback and capture.

For a reproducible still in an isolated player or an exported HTML page, pause, seek, then wait for the frame to finish drawing.

```js
const controller = new AbortController()
stage.pause()
stage.seek(2700)
await stage.whenRendered({ timeout: 20000, signal: controller.signal })
```

Without arguments the wait times out after 20 seconds. Call `controller.abort()` to cancel early. A new player command can supersede a pending frame. The wait checks two animation frames, pending fonts, image decoding and elements marked `aria-busy="true"` within layer shadow roots. Use that attribute for asynchronous canvas work and clear it only after drawing. Failed image decoding and busy-layer timeouts identify the owning scene and layer. A normal `flush()` only acknowledges commands and leaves the render loop alone.

## Encode a local video

Install FFmpeg on `PATH` and run one of these commands against the local editor. The video command accepts the same range, frame rate and width as the PNG command.

```sh
stage-engine video ./motor.mp4 '{"fps":60,"width":978}'
stage-engine video ./overlay.webm '{"start":250,"end":2250,"fps":30,"audio":false}'
```

MP4 uses H.264 (`libx264`) with AAC and pads odd dimensions to even sizes. Use a solid project background for MP4. WebM uses VP9 (`libvpx-vp9`) with Opus and preserves transparency in players with alpha support. The video runs for the number of captured frames divided by the requested fps. Align the range to whole frames for an exact duration.

Audio defaults to embedded mono or stereo tracks from the sequence and scenes opened on load. The capture page mixes them at 48 kHz from the same project snapshot, including offsets, fades, mutes and loops. External audio requires embedding or `"audio":false`. The CLI streams PNGs to FFmpeg and uses temporary disk space next to the destination for PCM (192 kB per second) and the encoded file. It publishes the completed file with an exclusive hard link, so the filesystem must support hard links. Ctrl+C cancels the export. An existing file stays untouched. GitHub Pages and the standalone HTML include no encoder.

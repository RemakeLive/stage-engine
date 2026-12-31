# Export

| Goal | Output | Where |
| --- | --- | --- |
| Continue editing | JSON with component source | Project → Save as JSON |
| Play in a browser | Standalone HTML | Export HTML |
| Inspect frames or composite later | PNG sequence | Local CLI and Chromium |
| Deliver a video | MP4 or WebM | Local CLI, Chromium and FFmpeg |

## Keep a portable project

After **Apply**, save the JSON. For a 3D project use **Export Stage** in [Stage Characters](./characters.md), then choose **Stage Studio → Export HTML** from that extension-enabled editor. The source file depends on the matching module for compilation.

## Check HTML offline

1. Open [Yoru](https://remakelive.github.io/stage-engine/#yoru) and choose **Export HTML**. Disconnect networking in the browser and open the downloaded file.
2. Play and seek to 13.5 seconds. For a project with audio, enable it with a user gesture. Embedded fonts, textures and audio remain available offline.
3. To confirm that editing still works, open the saved **JSON** in the editor. The HTML is a player.

Remote audio requires an allowed HTTPS origin, CORS and a direct response without redirects. Embed it before offline export. An exported HTML file can still require browser features such as WebGL 2.

## Render frames or video

Use the [development server and CLI](./integrations.md#control-a-local-editor) from current source. Select **Engine build** in the local editor. Install Chromium once. Install FFmpeg separately on PATH for video. Run the following from the repository root.

```sh
bun x --no-install playwright install chromium
node dist/cli.js frames ./motor-frames '{"start":0,"end":5400,"fps":30,"width":978}'
node dist/cli.js video ./motor.mp4 '{"start":0,"end":5400,"fps":30,"width":978}'
```

The range ends just before 5400 ms. At 30 fps it contains 162 samples. Stage seeks a paused capture player to each timestamp. A slow GPU increases processing time without changing the output duration. Use a finite sequence or one cycle of a single looping chapter. Pick unused destinations on a filesystem with hard links.

- **MP4** uses H.264 and AAC. Choose a solid background. Odd dimensions get padded to even sizes.
- **WebM** uses VP9 and Opus. Use a `.webm` destination for transparency in compatible players.
- **Audio** defaults to embedded clips in the sequence and load scenes, mixed at 48 kHz. Embed external clips or pass `"audio":false` in the options.

GitHub Pages and the standalone player have no encoder. The [local export reference](https://github.com/RemakeLive/stage-engine/blob/main/README.md#encode-a-local-video) describes filesystem and audio constraints.

## Wait for a frame

With current source, call `player.pause()`, `player.seek(2700)` and then `await player.whenRendered()` before reading pixels. This readiness method is absent from the 0.1.1 archive. Use [playback measurements](./performance-playback.md) to distinguish editor latency from capture speed.

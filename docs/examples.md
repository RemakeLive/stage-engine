# Examples gallery

Open **Project → Examples** in the [playground](https://remakelive.github.io/stage-engine/) to browse the current [Stage Assets catalog](./project-api.md). The walkthroughs below link directly to individual Vue projects. For local use, append the same fragment to `http://localhost:4180/`. Use **Code** to inspect the Vue files and **Project → Save as JSON** to keep your changes.

The [publisher notices](https://remakelive.github.io/stage-assets/api/v2/NOTICES.txt) cover the project code and bundled fonts. Keep the applicable licenses when redistributing an example.

On sites with **Project → Stage 3D**, open [Costa](https://remakelive.github.io/stage-engine/stage-3d/?project=costa), [Hanami](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami) or [Hanami Pond](https://remakelive.github.io/stage-engine/stage-3d/?project=hanami-pond) in a new tab. [Learn to edit and save](./project-api.md), [assemble the street](./costa.md) or [explore the annual garden](./hanami.md).

## Engine build

![A motor assembly on a blue background](https://remakelive.github.io/stage-assets/api/v2/engine.jpg)

[Open Engine build](https://remakelive.github.io/stage-engine/#engine) · [Watch the standalone player](https://remakelive.github.io/stage-engine/engine.html) · [Timeline](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/engine/document.ts) · [Motor.vue](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/engine/Motor.vue)

1. Pause at **1.5 s** for the gear train and **2.7 s** for the closed case. The 5.4-second cycle assembles twelve mechanisms, nine housing panels and thirty cooling fins.
2. At **4.717 s**, click a separated optical part. Expand its component track and compare the staggered start ticks. The [editor walkthrough](./editor.md) explains how to change a part.

The [Anime.js demo](https://animejs.com/editor) inspired the timing and appearance. WebGL 2 builds the meshes procedurally and derives each pose from `onFrame`, so you can seek in either direction. Reduced motion shows the assembled motor. The standalone route fetches the project online. For offline playback, choose **Export HTML** in the editor.

## Resonancia

![Five spheres inside the collision arena](https://remakelive.github.io/stage-assets/api/v2/impact.jpg)

[Open Resonancia](https://remakelive.github.io/stage-engine/#impact) · [Project](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/impact) · [Simulation](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/impact/physics.ts) · [Sound generation](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/impact/score.ts)

1. Enable audio and play from **2.8 s**. Watch five spheres rebound inside a 3D box during an 18-second loop. In **Audio**, mute individual stems to isolate the floor, walls including the ceiling, or sphere pairs.
2. In Stage Assets, change the initial positions, velocities or gravity in `examples/impact/physics.ts` or edit the scale or envelope in `examples/impact/score.ts`. [Rebuild the catalog](./project-api.md#publish-a-new-example) to regenerate the motion and sound.

A fixed 2 ms simulation records ballistic segments for Canvas 2D perspective projection and one event per impact. A pair increments both contact counters but produces one note. The first sphere’s counter determines pitch, closing speed determines gain and the surface determines timbre. Stage synthesizes three WAVs before playback so consecutive hits survive skipped frames, loops and seeks. JSON and HTML exports contain the baked performance.

## Órbita

![Graphic poster from the Órbita audio timeline](https://remakelive.github.io/stage-assets/api/v2/music.jpg)

[Open Órbita](https://remakelive.github.io/stage-engine/#music) · [Mix and timeline](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/music/document.ts) · [Poster.vue](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/music/Poster.vue)

1. Enable audio and play the 16-second scene from zero. The drum layer joins at **2 s**.
2. Seek back across the entrance, then compare the final second. The percussion ends at 15.5 s while the other layer fades.

## Onda Corta

![Radio tuning dial and lettering](https://remakelive.github.io/stage-assets/api/v2/animation.jpg)

[Open Onda Corta](https://remakelive.github.io/stage-engine/#animation) · [Scene order](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/animation/document.ts) · [Vue components](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/animation)

1. Scrub to **2.3 s** and select the dial in the opening scene.
2. Change its position, then scrub past **3.4 s** into the next scene. Undo and replay. One sequence clock spans the scene boundary.

## Tribuna Sur

![Sports broadcast overlay with scoreboard and an alert](https://remakelive.github.io/stage-assets/api/v2/overlay.jpg)

[Open Tribuna Sur](https://remakelive.github.io/stage-engine/#overlay) · [Signal payloads and layers](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/overlay/document.ts)

1. Open **Signals** and send the `goal` sample. Watch the transition over the persistent live layer.
2. Send `follow`, `gift` or `chat` with a different name. Compare the payload with the text on screen. [Drive these events from your app](./integrations.md).

<a name="linea-4"></a>

## Línea 4

![Transit presentation cover](https://remakelive.github.io/stage-assets/api/v2/presentation.jpg)

[Open Línea 4](https://remakelive.github.io/stage-engine/#presentation) · [Slide order and steps](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/presentation/document.ts) · [Slide components](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/presentation)

1. Advance from the cover with the right arrow. Continue through the travel-time comparison and station map.
2. Step back with the left arrow. Inspect the numbered motion triggers in the project. A step can reveal part of a slide before the presentation advances.

## Misti

![Volcano with a cutaway and geological labels](https://remakelive.github.io/stage-assets/api/v2/webgl.jpg)

[Open Misti](https://remakelive.github.io/stage-engine/#webgl) · [Scenes and quake data](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/webgl/document.ts) · [Volcano.vue](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/webgl/Volcano.vue)

1. Enable audio and pause the looping volcano at **19.2 s**. Inspect the WebGL canvas and the separate caption layer.
2. Resume and send the `quake` signal from **Signals**. Trigger it again within 6.6 seconds to replace the current seismograph event.

The terrain stays in place across 26-second loops. All tracks use synthesized sounds. Mute the wind, chamber pulses, eruption and timed tremor to leave four synthesized accents for the title and altitude counter, the three diagram markers, the eruption caption and the return to the summit. The alert has two seismic arrivals and leaves the main timeline running. Magnitude changes the graph and camera while the gain stays fixed.

In Spanish, choose **Simular sismo**. To expose that button in standalone HTML, pass `samples: [{ signal: 'quake', button: 'Simular sismo', data: { magnitude: 5.4 } }]` to `exportHtml`. Samples without `button` stay hidden. `#demo` still cycles automatically.

## Yoru · A Night in Bloom

![Lanterns, a shrine and moonlight over a mountain lake](https://remakelive.github.io/stage-assets/api/v2/yoru.jpg)

[Open Yoru](https://remakelive.github.io/stage-engine/#yoru) · [Starting and final JSON](https://remakelive.github.io/stage-engine/yoru.html) · [Source and notices](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/yoru)

1. Download **Starting JSON** and open it in Stage. Select **Code → Yoru.vue**, set `ridges = 7` and apply. Seek to **2.3 s**.
2. Set `shrine = true` and `lanterns = 108`. Apply and seek to **13.5 s**. Compare the three layers against **Final JSON**. The editable WebGL 2 loop lasts 17 seconds. The [32-second demonstration](https://x.com/1426879923910742017/status/2137315066445763045) includes editorial camera moves.

## NADIR

![Ocean expedition under a deep blue surface](https://remakelive.github.io/stage-assets/api/v2/nadir.jpg)

[Open NADIR](https://remakelive.github.io/stage-engine/#nadir) · [Twelve components](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/nadir) · [Signal bindings](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/nadir/document.ts)

1. Let the expedition build for **6 s**. Select the sonar or jellyfish layer and inspect the delayed entrance.
2. Send the two `gift` samples in quick succession. Each six-second reward plays in order while the expedition continues.

## Reusable blocks

The [block catalog](https://github.com/RemakeLive/stage-assets/blob/b0652430f581c9341cd7e166b99aa5849108a801/examples/blocks/catalog.ts) lists 15 [Vue sources](https://github.com/RemakeLive/stage-assets/tree/b0652430f581c9341cd7e166b99aa5849108a801/examples/blocks). Choose **Library** to browse them. Select a block to fetch its source and add it to your project. Compare the layers in Tribuna Sur with the default settings of its blocks.

- **Events** · Alert, Gift, Chat and Stinger listen for `follow`, `gift`, `chat` and `goal`.
- **Information** · LowerThird, Headline, Score, Goal, Ticker, Ranking, Chart and Countdown present data.
- **Atmosphere** · Vinyl, Pulse and Backdrop add motion or a background.

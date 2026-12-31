# Examples gallery

Choose **Open** to load a project in the [playground](https://remakelive.github.io/stage-engine/). Each link opens the editor with a specific URL fragment. For a local build, append the same fragment to `http://localhost:4180/`. Save work first. Use **Code** to inspect the Vue files and **Project → Save as JSON** to keep a copy.

Looking for a city or a cherry tree? [Costa](./costa.md) and [Hanami](./hanami.md) use a [separate 3D workflow](./characters.md).

## Engine build

![A motor assembly on a blue background](../playground/public/thumbnails/example-engine.jpg)

[Open Engine build](https://remakelive.github.io/stage-engine/#engine) · [Watch the standalone player](https://remakelive.github.io/stage-engine/engine.html) · [Timeline](https://github.com/RemakeLive/stage-engine/blob/main/examples/engine/document.ts) · [Motor.vue](https://github.com/RemakeLive/stage-engine/blob/main/examples/engine/Motor.vue)

1. Pause the 5.4-second cycle at **2.7 s** to see the assembled mechanism.
2. At **4.717 s**, click a part to find its object row. Expand a component track and compare the staggered start ticks. The [editor walkthrough](./editor.md) explains how to change a part.

## Resonancia

![Five spheres inside the collision arena](../playground/public/thumbnails/example-impact.jpg)

[Open Resonancia](https://remakelive.github.io/stage-engine/#impact) · [Project](https://github.com/RemakeLive/stage-engine/tree/main/examples/impact) · [Simulation](https://github.com/RemakeLive/stage-engine/blob/main/examples/impact/physics.ts) · [Sound generation](https://github.com/RemakeLive/stage-engine/blob/main/examples/impact/score.ts)

1. Enable audio and play from **2.8 s**. Listen for floor, wall and sphere collisions. The 18-second loop projects a simulated box onto Canvas 2D.
2. Mute one stem and replay the same impact. To change the paths and sounds together, edit gravity in `physics.ts` locally and reload. The simulation records events every 2 ms.

## Órbita

![Graphic poster from the Órbita audio timeline](../playground/public/thumbnails/example-music.jpg)

[Open Órbita](https://remakelive.github.io/stage-engine/#music) · [Mix and timeline](https://github.com/RemakeLive/stage-engine/blob/main/examples/music/document.ts) · [Poster.vue](https://github.com/RemakeLive/stage-engine/blob/main/examples/music/Poster.vue)

1. Enable audio and play the 16-second scene from zero. The drum layer joins at **2 s**.
2. Seek back across the entrance, then compare the final second. The percussion ends at 15.5 s while the other layer fades.

## Onda Corta

![Radio tuning dial and lettering](../playground/public/thumbnails/example-animation.jpg)

[Open Onda Corta](https://remakelive.github.io/stage-engine/#animation) · [Scene order](https://github.com/RemakeLive/stage-engine/blob/main/examples/animation/document.ts) · [Vue components](https://github.com/RemakeLive/stage-engine/tree/main/examples/animation)

1. Scrub to **2.3 s** and select the dial in the opening scene.
2. Change its position, then scrub past **3.4 s** into the next scene. Undo and replay. One sequence clock spans the scene boundary.

## Tribuna Sur

![Sports broadcast overlay with scoreboard and an alert](../playground/public/thumbnails/example-overlay.jpg)

[Open Tribuna Sur](https://remakelive.github.io/stage-engine/#overlay) · [Signal payloads and layers](https://github.com/RemakeLive/stage-engine/blob/main/examples/overlay/document.ts)

1. Open **Signals** and send the `goal` sample. Watch the transition over the persistent live layer.
2. Send `follow`, `gift` or `chat` with a different name. Compare the payload with the text on screen. [Drive these events from your app](./integrations.md).

## Línea 4

![Transit presentation cover](../playground/public/thumbnails/example-presentation.jpg)

[Open Línea 4](https://remakelive.github.io/stage-engine/#presentation) · [Slide order and steps](https://github.com/RemakeLive/stage-engine/blob/main/examples/presentation/document.ts) · [Slide components](https://github.com/RemakeLive/stage-engine/tree/main/examples/presentation)

1. Advance from the cover with the right arrow. Continue through the travel-time comparison and station map.
2. Step back with the left arrow. Inspect the numbered motion triggers in the project. A step can reveal part of a slide before the presentation advances.

## Misti

![Volcano with a cutaway and geological labels](../playground/public/thumbnails/example-webgl.jpg)

[Open Misti](https://remakelive.github.io/stage-engine/#webgl) · [Scenes and quake data](https://github.com/RemakeLive/stage-engine/blob/main/examples/webgl/document.ts) · [Volcano.vue](https://github.com/RemakeLive/stage-engine/blob/main/examples/webgl/Volcano.vue)

1. Enable audio and pause the looping volcano at **19.2 s**. Inspect the WebGL canvas and the separate caption layer.
2. Resume and send the `quake` signal from **Signals**. Trigger it again within 6.6 seconds to replace the current seismograph event.

## Yoru · A Night in Bloom

![Lanterns, a shrine and moonlight over a mountain lake](../playground/public/thumbnails/example-yoru.jpg)

[Open Yoru](https://remakelive.github.io/stage-engine/#yoru) · [Starting and final JSON](https://remakelive.github.io/stage-engine/yoru.html) · [Source and notices](https://github.com/RemakeLive/stage-engine/tree/main/examples/yoru)

1. Download **Starting JSON** and open it in Stage. Select **Code → Yoru.vue**, set `ridges = 7` and apply. Seek to **2.3 s**.
2. Set `shrine = true` and `lanterns = 108`. Apply and seek to **13.5 s**. Compare the three layers against **Final JSON**. The editable WebGL 2 loop lasts 17 seconds. The longer demonstration includes editorial camera moves.

## NADIR

![Ocean expedition under a deep blue surface](../playground/public/thumbnails/example-nadir.jpg)

[Open NADIR](https://remakelive.github.io/stage-engine/#nadir) · [Twelve components](https://github.com/RemakeLive/stage-engine/tree/main/examples/nadir) · [Signal bindings](https://github.com/RemakeLive/stage-engine/blob/main/examples/nadir/document.ts)

1. Let the expedition build for **6 s**. Select the sonar or jellyfish layer and inspect the delayed entrance.
2. Send the two `gift` samples in quick succession. Each six-second reward plays in order while the expedition continues.

## Reusable blocks

The [block catalog](https://github.com/RemakeLive/stage-engine/blob/main/examples/blocks/catalog.ts) lists 15 [Vue sources](https://github.com/RemakeLive/stage-engine/tree/main/examples/blocks). Start with Tribuna Sur and compare its layer definitions with the catalog defaults.

- **Events** · Alert, Gift, Chat and Stinger listen for `follow`, `gift`, `chat` and `goal`.
- **Information** · LowerThird, Headline, Score, Goal, Ticker, Ranking, Chart and Countdown present data.
- **Atmosphere** · Vinyl, Pulse and Backdrop add motion or a background.

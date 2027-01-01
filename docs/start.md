# Getting started

## Make a change in the browser

The [playground](https://remakelive.github.io/stage-engine/) starts with a blank project on a fresh visit. Choose **Browse examples** or **Project → Examples** for a complete scene or **Library** for a reusable block. Both load from the [catalog](./project-api.md) over the network. Save your work before switching projects.

1. Open [Yoru in the playground](https://remakelive.github.io/stage-engine/#yoru) in a browser with WebGL 2. Wait for the preview to compile.
2. Pause and seek to **13.5 s**. Select **Code → Yoru.vue**. Change `lanterns` from `108` to `12` and choose **Apply**. Compare the sky at the same time.
3. Choose **Project → Save as JSON**. Open the downloaded file with **Project → Open a JSON file**. The Vue change should still be there.
4. Choose **Export HTML** and open the result without a network connection. Keep the JSON for the next edit.

If your device lacks WebGL 2, open [Onda Corta](https://remakelive.github.io/stage-engine/#animation) and edit a title instead. Switch **Language / Idioma** to English or Spanish. Scene names, authored captions and signal IDs stay as written.

## Run from source

Use Node 24 and Bun 1.4.4 for all the guides. The core supports Node 22 or later. The static playground needs no account or installation.

```sh
git clone https://github.com/RemakeLive/stage-engine.git
cd stage-engine
bun ci
bun run dev
```

Open `http://localhost:4180/`. Use this server for [local commands](./integrations.md) and [video export](./export.md). The hosted editor has no local control endpoint.

## Choose your next project

- [Examples](./examples.md) covers timelines, presentations, audio and signal-driven overlays.
- [API and compilation](./api.md) embeds a scene in a Vue or JavaScript application.
- Open **Project → Stage 3D** for [editable tours](./project-api.md) on enabled sites. The [full lab](./characters.md) also includes a rig editor. WebGL examples like Yoru work in the ordinary editor.

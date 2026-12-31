# Scene audio

## Add a clip

In the [signal example](./api.md#start-a-scene-with-a-signal), keep the document and compiler setup. Replace the player creation and signal call with this code. Supply a button and replace the example URL and origin with your own HTTPS host, or omit the remote bed for a local test.

```ts
import { synthesize } from '@remakelive/stage-engine'

const bell = synthesize(600, t => Math.sin(2 * Math.PI * 660 * t) * Math.exp(-8 * t))
document.scenes[0]!.audio = [
  { id: 'bell', src: bell, volume: 0.6, fadeIn: 5 },
  { id: 'bed', src: 'https://media.example.org/bed.mp3', start: 400,
    offset: 1000, loop: true, end: 4900, fadeOut: 500, volume: 0.3 },
]
const options = { audioOrigins: ['https://media.example.org'] }
const button = globalThis.document.querySelector<HTMLButtonElement>('button')!
const soundPlayer = await createPlayer(element, await compiler.compile(document), options)
button.onclick = async () => {
  await soundPlayer.enableAudio()
  soundPlayer.signal('order.created', { customer: { name: 'Valeria' } })
}
soundPlayer.setVolume(0.8)
```

## Timing and playback

- Each scene run has its own mix. `start`, exclusive `end`, `offset` into the file, `fadeIn` and `fadeOut` use milliseconds. Loops restart at `offset`. `muted` silences a clip. Gains range from 0 to 1.
- `synthesize` generates up to 60 seconds of mono WAV from a function of seconds returning samples in [-1, 1]. The document stores the resulting data URL, not executable code.
- The host decodes clips using Web Audio after a user gesture. Playback follows the scene clock, including pause, seek and rate changes (which also change pitch). Late decodes join at the current position. Hidden tabs silence playback. This is frame-based synchronization, not sample-accurate scheduling.

## Import and export

- Remote clips require HTTPS, CORS, no redirects and explicit `audioOrigins` on the player or `exportHtml`. These origins are separate from the component iframe's `origins`. Use embedded audio for offline playback. In the playground, **Audio → Archivo / URL** embeds the file after decoding it (12 MiB per import). **Sonidos** generates effects. Large embedded projects may exceed browser storage. Save a JSON copy.
- In the CLI, replace the scene's `audio` array via `update_scene`, or send `set_volume` with `{"volume":0.5}` for runtime gain. Neither unlocks autoplay. The exported HTML includes an activation button.

Compare the independent tracks in [Misti](./examples.md#misti) with the collision score in [Resonancia](./examples.md#resonancia). For local video mixing, see [export](./export.md#encode-a-local-video).

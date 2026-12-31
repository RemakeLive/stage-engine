# Components and motion

Components can use `useLayer()` (time, duration, data, step), `onFrame()` and `useStage()` from `@remakelive/stage-engine/component`. CSS animations follow pause, seek and rate. Timers and other animation libraries keep their own clock unless you drive them from `onFrame()`.

See [component tracks](./component-tracks.md) for staggered animation, named markers and timeline rows.

## Motions

A motion animates any property of the layer (`target: 'root'`, the default) or of the elements with a matching `data-motion`.

```ts
{ target: 'word', at: 'start', delay: 200, duration: 700, spread: 300, ease: 'outExpo',
  properties: { y: [60, 0], opacity: [0, 1], '--glow': ['0px', '12px'] } }
```

- `at`: `start`, `end` (finishes with the layer) or a step number.
- Shortcuts: `x`, `y`, `z`, `rotate`, `rotateX`, `rotateY`, `skewX`, `skewY`, `scale`, `scaleX`, `scaleY`, `blur`, `draw` (SVG strokes) and `radial`. Any other name is a CSS property or variable.
- `ease`: names such as `outBack`, `cubic-bezier(…)`, `steps(n)` or `spring(bounce)`.
- `enter()`, `exit()` and `emphasize()` return ordinary motions.

## Typed layer and object controls

Declare optional `controls` next to a component's `source`. Keys match its Vue props. The editor reads the JSON declarations without running the SFC. Each layer inherits the defaults and saves its own overrides in `props`.

```ts
import type { PropertyControl } from '@remakelive/stage-engine'

const controls: Record<string, PropertyControl> = {
  camera: { type: 'number', label: 'Camera', group: 'View', default: 0, min: -180, max: 180, step: 1, unit: '°' },
  shellTint: { type: 'color', default: '#ffffff' },
  finish: { type: 'option', options: ['matte', 'gloss'], default: 'matte' },
  lit: { type: 'boolean', default: true },
}
```

Labels and groups are optional. Numbers accept optional limits and a positive step measured from `min` (or zero). Two limits enable the slider. Colors use `#RRGGBB` and options are distinct nonempty strings. Invalid declarations or overrides reject the edit. A signal value outside the declared type, range or options uses the linked fallback, then the component default.

Use the code icon beside a property to jump to its `defineProps` declaration in the current draft. For typed controls the shared default above the source editor belongs to the component's Stage metadata. Changing it immediately updates inheriting layers, including linked properties without their own fallback. It never rewrites the Vue source or applies pending drafts. Use `set_control_default {"id":"Motor","name":"spacing","value":1.2}` from the CLI. Computed keys, imported types and dynamic expressions stay editable by hand.

The editor keeps unapplied drafts in the current tab across reloads when browser storage is available. JSON and HTML exports use the applied document. If another tab saves a newer project, the tab with pending changes keeps a separate copy. Download that copy as JSON after applying its drafts to keep it after closing the tab.

When a CLI edit arrives during a Vue draft, Apply merges independent changes to the script, template and style of a simple single-file component. It asks before replacing a block changed on both sides. Changes to file structure, nested templates or repeated blocks require a whole-file decision.

Set the optional `object` on a control to a stable `data-stage-object`, `data-motion` or `useObjectPicker` ID. Selecting that object brings its controls above the layer fields. The Objects section also lets you reset hidden parts. Prop names remain unique across the component and values stay on the layer. In **Engine build**, pause at 4717 ms and select **Lente**. Run `get_controls {"scene":"engine","layer":"motor","object":"lens"}` to inspect its axial offset. Try `set_control {"scene":"engine","layer":"motor","object":"lens","name":"lensOffset","value":0.5}`. An explicit object guards against editing a different part.

In **Engine build**, select **Motor** and adjust the camera, part spacing and shell tint while paused. `get_controls {"scene":"engine","layer":"motor"}` returns the declarations, effective values and saved overrides. `set_control {"scene":"engine","layer":"motor","name":"camera","value":30}` edits one instance. On a linked prop it edits the fallback. Pass `null` to reset it while keeping `$from`. Use `update_layer` to explicitly replace a link. `set_component` accepts `controls` and preserves an existing declaration on source-only edits.

## Selecting objects inside a layer

Pause the [motor example](https://remakelive.github.io/stage-engine/#engine) at 4717 ms and click the bezel, lens or rotor. The outline, canvas, inspector and timeline share the same selection. **Alt + click** cycles overlapping hits within a layer. **Esc** goes to the parent and **Enter** returns to the child. The editor exposes the selected object's ID in `get_state().selection.object`. Placement handles still move the whole layer.

For HTML or SVG, mark an element with `data-stage-object="dial"` and optionally `data-stage-name="Dial"`. Nest markers to declare parents. The editor also recognizes `data-motion` and selects the matching target for new motion presets. Repeated IDs form one group. Keep IDs stable and unique within a layer.

For Canvas 2D and WebGL, register a picker in the component's `<script setup>` and bind its ref to the canvas. Use backing pixels, measured from the top left, for both point queries and bounds. Return `null` for transparent pixels or a list of IDs in front-to-back order for overlapping hits.

```js
import { useTemplateRef } from 'vue'
import { useObjectPicker } from '@remakelive/stage-engine/component'

const canvas = useTemplateRef('surface')
useObjectPicker(canvas, {
  objects: () => [{ id: 'dial', name: 'Dial', bounds: { x: 40, y: 40, width: 80, height: 80 } }],
  pick: (x, y) => Math.hypot(x - 80, y - 80) <= 40 ? 'dial' : null,
})
```

An object can specify a `parent` ID. Return only objects present at the current time. The editor requests metadata on selection and when the preview settles. It hides bounds during playback. The motor stores group IDs in the shade channel of its existing depth-tested texture and reads just four texels per pointer query.

## Native APIs

A browser component can use WebGL2, Canvas 2D, Web Workers from a `blob:` URL, WebAssembly, `OfflineAudioContext`, `FontFace` or DOM events. `examples/webgl` uses most of them in a 3D scene. Follow the Stage clock for repeatable capture.

- Draw from the `time` of `onFrame()`, not from a clock of your own. Pause, seek and rate then work without more code.
- Put `aria-busy="true"` on an element while something is loading. `capture` and the thumbnails wait for it.
- Release GPU resources in `onBeforeUnmount()` (for example by clearing canvas dimensions). Prefer that over `WEBGL_lose_context`, which Firefox logs as a console warning on every remount.

The isolated player has an opaque origin. It has no `localStorage`, cookies, camera or microphone, and it has network access only to the `origins` that you pass. `mountStage` has the permissions of your page.

## Import an external module

Pass its source as an ES module using `compiler.compile(document, { modules: { animejs: source } })`.

The CLI also supplies the editor's local `animejs` module. Save NADIR as JSON, then run `stage-engine build stage.json nadir.html`. The exported file runs offline. Trigger its reward scene with `dispatchEvent(new CustomEvent('stage:signal', { detail: { name: 'gift', data: { name: 'Luna', gift: 'Rosa' } } }))`. Projects that don't import `animejs` omit the library entirely. For other external modules, use the compiler API above.

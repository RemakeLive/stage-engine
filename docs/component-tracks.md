# Component tracks and markers

A layer can declare local markers in milliseconds. With `markers: { build: 1000, release: { after: 'build', offset: 1700 } }` the following motion starts at 2900 ms relative to the layer.

```js
{ channel: 'lidOut', target: 'lid', marker: 'release', delay: 200,
  elements: 3, spread: 300, duration: 700, ease: 'linear', properties: { amount: [0, 1] } }
```

In Vue, keep `const layer = useLayer()` in setup and sample `layer.sample('lidOut', 'amount', i)` during `onFrame` for member 0, 1 or 2. Live samples honor reduced motion like DOM tracks, settling finite motions and holding repeating infinite ones at the start. An optional fourth argument selects an exact static pose in layer milliseconds, independent of that preference. Use it for a still poster, such as Motor’s assembled view at 2700 ms. Each channel is unique within a layer. It drives component code instead of applying CSS. A missing property or out-of-range member yields `undefined`. Set `target` to a matching object picker ID to link the track to the inspector. Unmarked DOM motions retain their existing behavior.

In Motion, expand Markers to create one at the playhead, link its time to another marker or edit its offset. Only start motions can link to a marker. Detaching keeps the absolute start. Linking clamps it to the marker if earlier. The editor rejects cycles and missing markers. Ctrl/Cmd + wheel zooms around the pointer, and Fit restores the whole timeline. A selected staggered component track shows up to 64 representative start ticks. The local API accepts `update_layer` with a replacement `markers` map and `update_motion` with `marker` and `delay`.

## Object rows

Targeted channels appear under collapsible object rows in the timeline. Opening a motion reveals its property lanes. The visual order does not change the motion indices used by commands. For a channel shared by several pickable objects, supply `members` with one picker ID per element in sampling order. IDs can repeat. For example, `target: 'core', elements: 3, members: ['core', 'lens', 'rim']` keeps the lens selected when you open the shared motion. The target is the fallback when there is no matching selection. These labels do not change how the player samples a channel.

For staggered channels, **Stagger element** chooses a one-based member in the
motion inspector. The highlighted tick, diamonds, time field and curve sample
all use that member’s actual start, including markers, delay and stagger order.
This cursor is local to the editor. Editing a keyframe still changes the shared
channel for every member. A step-triggered motion has no fixed scene time.

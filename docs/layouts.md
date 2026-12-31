# Layouts by canvas size

Use the [local CLI](./cli.md) from a current checkout for the commands below. Replace `stage-engine` with `node dist/cli.js` when running from source. The first two examples use a `main` scene with `title` and `cta` layers. The variant example uses a saved [Engine build](./examples.md#engine-build) project.

## Override a format

Select a layer, choose a canvas format and open **Design → Position**. **Customize 1080 × 1920** makes placement edits local to that exact size. The other sizes keep the shared layout. Click a field chip to inherit that value again or **Reset** to remove the current layout. Changing the canvas size keeps the same layer IDs, components, signal bindings, animation and timing.

Version 1 documents can add an optional `layouts` map to any layer. For example, `"layouts": { "1080x1920": { "x": 48, "width": 984 } }` changes two values in portrait. Each entry inherits omitted fields from the layer. Supported fields are `x`, `y`, `width`, `height`, `scale`, `rotate`, `opacity`, `justify` and `align`. The player uses the document dimensions, independent of browser window size or zoom. Use `layoutFor(layer, document)` to inspect the resolved values in code.

```sh
stage-engine edit project.json update_document '{"changes":{"width":1080,"height":1920}}'
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","changes":{"x":48,"width":984}}'
stage-engine build project.json portrait.html
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","changes":{"x":null}}'
stage-engine edit project.json set_layer_layout '{"scene":"main","layer":"title","reset":true}'
```

An empty entry activates local editing. While it exists, `update_layer` writes placement fields to the current size. Other fields stay shared. Supplying a whole `layouts` map in `update_layer` replaces the map and applies accompanying placement fields to the base. Files without this map retain their original absolute coordinates. Older readers with strict validation require a newer engine to open files containing `layouts`.

## Groups and stacks

Select a layer and open **Design → Group layers**. Check the other layers in the preferred flow order. Free mode preserves the original boxes. Choose a row or column to pack their explicit sizes with a gap, padding and cross-axis alignment. The stack fits the layer boxes, including their scale. By default, text and font changes inside those boxes do not alter the flow. Hidden and timed layers keep their slots to avoid jumps. Anchors position the stack against the canvas and set the pivot for rotation and scale. In free mode the anchor is only a pivot.

Enable **Design → Fit to content** on a text layer to size it to its contents. The editor and exported HTML wrap at the authored width (or the canvas width) and reflow the stack when signal text changes or a font finishes loading. The option can be set per format. Turn it off to restore the fixed box and resize handles. Use fixed boxes for components drawn entirely with absolute positioning.

Set `fitContent: true` with `update_layer` to enable this behavior programmatically. Each scene instance keeps its own measurements. Until the first measurement, or in tools without a renderer, layout uses the authored dimensions. Measured sizes are never written to the project.

```sh
stage-engine edit project.json group_layers '{"scene":"main","group":"header","layers":["title","cta"]}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","changes":{"flow":"row","gap":24,"padding":48}}'
stage-engine edit project.json update_document '{"changes":{"width":1080,"height":1920}}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","local":true,"changes":{"flow":"column","reverse":true}}'
stage-engine edit project.json update_group '{"scene":"main","group":"header","reset":true}'
stage-engine edit project.json ungroup_layers '{"scene":"main","group":"header"}'
```

The optional version 1 scene field `groups` contains disjoint lists of layer IDs. The layer array still defines paint order. Use `layoutScene(scene, document)` for final canvas coordinates. `update_layer` accepts canvas positions and converts them to free coordinates or fine stack offsets (`stackX`, `stackY`). Use the layer format toggle for local child edits and the separate group format toggle for local distribution. Ungrouping preserves the current and authored format poses. Grouped documents need a reader that supports groups.

## Reusable control variants

On a layer with [typed controls](./components.md#typed-layer-and-object-controls), adjust its values and open **Design → Variants**. Enter a unique ID such as `closeup` and choose **Save and apply**. This moves the fixed control values into a reusable project preset, preserves signal links and leaves unrelated properties untouched. Other instances of the same component can select that preset. Their own overrides take priority. Reset an override to inherit from the preset again.

Use **Variant from signal** to read a preset ID from the payload that opens a scene. For example, `camera.shot` handles `{"camera":{"shot":"closeup"}}`. Unknown IDs and presets belonging to a different component fall back to the selected variant, then to the component defaults. Exported HTML uses the same lookup. The snapshot saves authored values and excludes live payloads.

```sh
stage-engine edit project.json save_variant '{"scene":"engine","layer":"motor","id":"closeup"}'
stage-engine edit project.json update_layer '{"scene":"engine","layer":"motor","changes":{"variant":{"$from":"camera.shot","default":"closeup"}}}'
stage-engine edit project.json update_layer '{"scene":"engine","layer":"motor","changes":{"variant":null}}'
stage-engine edit project.json remove_variant '{"id":"closeup"}'
```

Version 1 projects store presets in the optional `variants` array. Each entry contains a unique `id`, a `component` ID, and `values` keyed by declared control names. Removing a preset referenced by a fixed choice or fallback requires clearing that reference first.

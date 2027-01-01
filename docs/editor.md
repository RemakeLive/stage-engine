# Editor and timeline

## Inspect one part

1. Open [Engine build](https://remakelive.github.io/stage-engine/#engine), click the transport clock, type **4717** in **Playhead (ms)** and press **Enter**. Pick the lens or rotor. **Alt + click** cycles overlapping objects. **Escape** goes back to the layer.
2. In the inspector, change the selected part’s axial offset. Inspect the same part at **2.7 seconds**. Use **Undo** to return to the original pose.
3. Expand its motion row and choose a stagger member. Diamonds and the curve reflect the selected member’s start time. A keyframe edit affects the shared channel. See [object rows](./component-tracks.md#object-rows).

## Work with time

Click the underlined transport clock to jump to an exact time. It displays seconds to the nearest millisecond. When only the range control is available, use **Playback range → Playhead (ms)**. Both routes accept milliseconds, including fractions. **Pause and go** stops at that time without changing the loop points or adding a history entry. **Escape** closes the menu without seeking. JSON and player methods use milliseconds. Use **Ctrl/Cmd + wheel** to zoom the timeline and **Fit** to restore the full range. A marker can follow another marker with an offset. Detach it to preserve the absolute time.

| Project | What advances it | Try it |
| --- | --- | --- |
| Timed sequence | Scene durations, play and seek | [Onda Corta](./examples.md#onda-corta) |
| Presentation | Numbered steps and slide navigation | [Línea 4](./examples.md#linea-4) |
| Overlay | Load or a matching signal | [Tribuna Sur](./examples.md#tribuna-sur) |

## Inspect a component

Open **Code**, select a Vue file and change its source. **Apply** or **Ctrl + Enter** recompiles it. Select **Vize · JS** to inspect generated JavaScript and **WindRust · CSS** for generated utility styles. Return to **Vue** to edit the original.

A layer instance has its own position and props. Multiple layers can refer to one component. Editing that source affects every instance. Use separate props or a saved control variant when only one instance should differ.

## Keep your work

Use **Project → Save as JSON** before opening a different example. Reopen that file with **Project → Open a JSON file**. Local drafts belong to the browser and can conflict across tabs. Embedded sessions leave persistence to their host. See [export formats](./export.md) for transferring a project.

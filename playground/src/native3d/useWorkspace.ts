import { computed, defineAsyncComponent, inject, provide, ref, shallowRef, watch, type InjectionKey } from 'vue'
import { locale } from '../i18n.ts'
import type { Studio } from '../studio.ts'
import type { Viewport } from './runtime.ts'
import type { Model } from './model.ts'

export const enabled = import.meta.env.VITE_STAGE_3D === '1'

// The cursor and tool preferences are UI state. The layer, props and clock
// always come from Studio, including during undo/redo and external edits.
function workspace(studio: Studio, ui: { embedded: boolean; opened(): void; help(): void; toggle(): void }) {
  const { document, selection, state, run, projectRevision, locked } = studio
  // The inspector and viewport are siblings. Share only the current GPU
  // readback, never a second scene document or a stale material instance.
  const surface = shallowRef<Viewport>()
  const materialsRevision = ref(0)
  provide('nativeModelMaterials', (id: string) => {
    void materialsRevision.value
    return surface.value?.modelMaterials(id)
  })
  provide('nativeModelClips', (id: string) => {
    void materialsRevision.value
    return surface.value?.modelAnimations(id)
  })
  function mounted(viewport?: Viewport) { surface.value = viewport }
  function materialsReady() { materialsRevision.value++ }
  const requested = ref(false)
  const entering = ref(false)
  const autoKey = ref(false)
  const id = ref('')
  const api = shallowRef<typeof import('./bridge.ts')>()
  watch(() => document.value.components.Stage3D?.source, async source => {
    if (enabled && !ui.embedded && source && !api.value) api.value = await import('./bridge.ts')
  })
  const scene = computed(() => document.value.scenes.find(s => s.id === selection.scene))
  const layer = computed(() => scene.value?.layers.find(l => l.id === selection.layer && l.component === 'Stage3D'))
  const key = computed(() => layer.value && selection.scene + '/' + layer.value.id)
  const installed = computed(() => !!api.value?.nativeDocument(document.value))
  const model = computed(() => {
    if (!layer.value || !installed.value) return
    return api.value!.inspectModel(layer.value)
  })
  const active = computed(() => requested.value && !!model.value)
  const start = computed(() => layer.value?.start ?? 0)
  const now = computed(() => state.value?.active.findLast(item => item.scene === selection.scene)?.time)
  // The exact closing frame belongs to the scene, but a trimmed layer's end
  // stays exclusive even when the playhead reaches the end of the scene.
  function inLayer(t: number) {
    const end = layer.value?.end
    return t >= start.value && t <= (scene.value?.duration ?? Infinity)
      && (end === undefined || t < end || (t === end && end === scene.value?.duration))
  }
  const selectedMarks = computed(() => model.value && api.value?.marks(model.value, id.value))
  const addressedKey = computed(() => {
    const clock = now.value
    if (clock === undefined || !selectedMarks.value) return
    // Seeking across chapters adds and subtracts the sequence offset. Match
    // only within that roundoff, and use the original local timestamp.
    let distance = 8 * Number.EPSILON * Math.max(1, clock, state.value?.time ?? 0)
    let nearest: number | undefined
    for (const { at } of selectedMarks.value) {
      const sceneTime = start.value + at
      const delta = Math.abs(sceneTime - clock)
      if (delta > distance || !inLayer(sceneTime)) continue
      if (!delta) return at
      nearest = at
      distance = delta
    }
    return nearest
  })
  const time = computed(() => {
    if (addressedKey.value !== undefined) return addressedKey.value
    const elapsed = Math.max(0, (now.value ?? 0) - start.value)
    const rounded = Math.round(elapsed)
    // Fractional playback times can round up into an excluded clip endpoint.
    return inLayer(start.value + rounded) ? rounded : Math.floor(elapsed)
  })
  const outside = computed(() => now.value === undefined || (addressedKey.value === undefined && !inLayer(now.value)))
  const isLocked = computed(() => !!key.value && locked.has(key.value))
  const playing = computed(() => !!state.value?.playing && !state.value.ended)
  const pending = ref(false)
  const disabled = computed(() => studio.loading.value || studio.busy.value || studio.seeking.value || pending.value || playing.value ||
    outside.value || isLocked.value || !!layer.value?.hidden)
  const es = computed(() => locale.value === 'es')
  const panel = computed(() => model.value && {
    model: model.value, id: id.value, time: time.value, disabled: disabled.value, es: es.value, autoKey: autoKey.value,
  })
  const track = computed(() => {
    if (!model.value || !api.value || !selectedMarks.value || id.value === '@world') return
    const item = model.value.objects.find(o => o.id === id.value)
    const actor = model.value.actors.find(o => o.id === id.value)
    return {
      name: item ? api.value.title(item, es.value) : actor?.id ?? (es.value ? 'Cámara' : 'Camera'),
      times: selectedMarks.value.map(k => k.at + start.value).filter(inLayer),
      current: outside.value ? undefined : start.value + time.value,
    }
  })
  // Include every track, even when the cursor moves to another object or layer.
  const extent = computed(() => {
    if (!installed.value || !scene.value || scene.value.duration) return
    let end = 0
    for (const layer of scene.value.layers) {
      if (layer.component !== 'Stage3D' || layer.end !== undefined) continue
      const { objects, shots, actors, captions, atmosphereKeys } = api.value!.inspectModel(layer)
      const last = Math.max(shots.at(-1)!.at, ...objects.map(o => o.keys?.at(-1)?.at ?? 0),
        ...actors.map(a => Math.max(a.path?.at(-1)?.at ?? 0, a.cues.at(-1)?.at ?? 0)),
        captions?.at(-1)?.at ?? 0, atmosphereKeys?.at(-1)?.at ?? 0)
      end = Math.max(end, (layer.start ?? 0) + last)
    }
    return end
  })
  const ratio = computed(() => {
    const layout = studio.layout.value.scenes.find(s => s.id === selection.scene)?.layers.find(l => l.id === selection.layer)
    return (layout?.width || document.value.width) / (layout?.height || document.value.height)
  })
  function close() { requested.value = false }
  watch(projectRevision, () => { close(); id.value = '' })
  watch([key, model], ([next, data], [previous, prior]) => {
    if (!data) return close()
    if (!prior || next !== previous || (id.value && id.value !== '@world' && ![...data.objects, ...data.actors].some(o => o.id === id.value))) {
      id.value = data.objects[0]?.id ?? data.actors[0]?.id ?? ''
    }
  })
  watch(() => selection.motion, motion => { if (motion !== null) close() })
  const report = (message: string) => { studio.error.value = message }
  const select = (value: string) => { id.value = value }
  async function enter() {
    if (!enabled || entering.value || !scene.value || studio.loading.value) return false
    const revision = projectRevision.value, source = document.value, place = selection.scene
    const valid = () => projectRevision.value === revision && selection.scene === place
    entering.value = true
    try {
      api.value = await import('./bridge.ts')
      if (!valid() || document.value !== source) return false
      // The queue owns all player commands. A pending seek, document change
      // or still-playing scene must cross its acknowledgement barrier.
      const reuse = layer.value && selection.motion === null && now.value !== undefined &&
        installed.value && studio.pausedAndCurrent()
      if (!reuse && (!await run('pause', {}, valid) || !valid() || document.value !== source)) return false
      let target = api.value.nativeDocument(source)
        ? layer.value ?? scene.value.layers.find(l => l.component === 'Stage3D') : undefined
      if (!target) {
        if (!await run('add_stage_3d', { scene: place }, () => valid() && document.value === source)) return false
        target = scene.value.layers[0]
      }
      if (!target || (!reuse && !await run('select', { scene: place, layer: target.id }, valid)) || !valid()) return false
      // An already open scene keeps its exact position. Closed overlays must
      // first be opened, just like clicking a zero-position timeline ruler.
      if (now.value === undefined && !await run('seek', { scene: place, time: start.value }, valid)) return false
      if (!valid() || !model.value) return false
      requested.value = true
      ui.opened()
      return true
    } catch (e) {
      report(e instanceof Error ? e.message : String(e))
      return false
    } finally { entering.value = false }
  }
  async function edit(next: Model, selected?: string) {
    if (!active.value || disabled.value || !model.value || next === model.value) return
    const before = document.value, target = key.value
    pending.value = true
    try {
      const ok = await run('edit_stage_3d', {
        scene: selection.scene, layer: selection.layer, props: next,
      }, () => document.value === before && target === key.value && !isLocked.value)
      if (ok && key.value === target && selected !== undefined) select(selected)
    } finally { pending.value = false }
  }
  function seek(value: number) {
    const rev = projectRevision.value
    void run('pause', {}, rev)
    void run('seek', { scene: selection.scene, time: start.value + value }, rev)
  }
  return { active, installed, extent, es, entering, panel, track, ratio, autoKey, outside, isLocked, playing, layer, key, ui,
    enter, close, edit, seek, select, report, mounted, materialsReady }
}

export const Workspace3D = enabled ? defineAsyncComponent(() => import('./Workspace.vue')) : undefined
export const Tree3D = enabled ? defineAsyncComponent(() => import('./Hierarchy.vue')) : undefined
export const Inspector3D = enabled ? defineAsyncComponent(() => import('./Inspector.vue')) : undefined

const context: InjectionKey<ReturnType<typeof workspace>> = Symbol('Stage 3D')
export function useWorkspace(...args: Parameters<typeof workspace>) {
  const session = workspace(...args)
  provide(context, session)
  return session
}
export const useCanvasWorkspace = () => inject(context)!

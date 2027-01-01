<script setup lang="ts">
import { enabled as nativeEnabled, useCanvasWorkspace, Workspace3D } from './native3d/useWorkspace.ts'
import { t, type Message } from './i18n.ts'
import { FolderOpen, ChevronDown, Grid3X3, Hand, Ratio, Magnet, Maximize, Minimize, Minus, Plus, ScanLine } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Layer } from '../../src/index.ts'
import { pick, type Hit } from './pick.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio, showExamples } = defineProps<{ studio: Studio; showExamples: boolean }>()
const emit = defineEmits<{ library: []; examples: [] }>()
const { layout: document, selection, run, state, locked, place, bundle, loading, projectRevision } = studio
const area = ref<HTMLElement>()
const viewport = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const size = ref({ width: 1, height: 1 })
const native = useCanvasWorkspace()
const { active: in3D, panel: nativePanel, autoKey } = native
// Keep the old composition covered until the iframe has reconciled its views.
const covered = ref(false)
watch(in3D, async (hidden, _, cleanup) => {
  let current = true
  cleanup(() => { current = false })
  covered.value = true
  try {
    await studio.setCompositionHidden(hidden)
  } catch (error) {
    if (current && !loading.value) native.report(String(error))
  } finally {
    if (current) covered.value = hidden
  }
})
const grid = ref(false)
const safe = ref(false)
const magnet = ref(true)
const wide = defineModel<boolean>('wide', { required: true })
const zoom = ref(100)
const backdrop = ref('studio')
const panMode = ref(false)
type Box = { x: number; y: number; width: number; height: number; rotate: number }
const moved = shallowRef<Box>()
type Guides = { x?: number; y?: number }
const guides = shallowRef<Guides>({})

const formats: Array<[Message, number, number]> = [['Horizontal', 1920, 1080], ['Vertical', 1080, 1920], ['Cuadrado', 1080, 1080], ['Retrato', 1080, 1350], ['HD', 1280, 720]]
const format = computed(() => formats.findIndex(([, width, height]) => width === document.value.width && height === document.value.height))
const ratio = computed(() => ['16:9', '9:16', '1:1', '4:5', '16:9'][format.value])
const backdrops = [['studio', 'Estudio'], ['checkers', 'Transparente'], ['black', 'Negro'], ['white', 'Blanco'], ['green', 'Croma']] as const

const scale = computed(() => (Math.min(size.value.width / document.value.width, size.value.height / document.value.height) * zoom.value) / 100)
const canPan = computed(() => zoom.value > 100 && size.value.width > 0 && size.value.height > 0 &&
  (document.value.width * scale.value > size.value.width + 1 || document.value.height * scale.value > size.value.height + 1))
watch(canPan, canScroll => { if (!canScroll) panMode.value = false })
watch(projectRevision, () => { panMode.value = false })
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
// A stack can expose both a new instance and part of an older one at once.
const pickedRun = studio.pickedRun
let selectionRevision = 0
watch([() => selection.scene, () => selection.layer, projectRevision], () => {
  selectionRevision++
  pickedRun.value = undefined
}, { flush: 'sync' })
const active = computed(() => {
  const runs = state.value?.active
  if (pickedRun.value !== undefined) {
    const picked = runs?.find(item => item.key === pickedRun.value && item.scene === selection.scene)
    if (picked) return picked
  }
  return runs?.findLast(item => item.scene === selection.scene)
})
const activeKey = computed(() => active.value?.key)
const boxOf = (layer: Layer): Box => ({ x: layer.x ?? 0, y: layer.y ?? 0, width: layer.width ?? document.value.width, height: layer.height ?? document.value.height, rotate: layer.rotate ?? 0 })
const hover = ref<string>()
let pending: ReturnType<typeof setTimeout> | undefined
let revision = 0
let cancelGesture: (() => void) | undefined
function clearHover() {
  revision++
  clearTimeout(pending)
  hover.value = undefined
}
watch(panMode, clearHover)
function inspect(event: PointerEvent) {
  if (cancelGesture) return
  clearHover()
  if (panMode.value || event.buttons || event.pointerType === 'touch' || state.value?.playing) return
  const request = revision
  // Only probe once after the pointer comes to rest, never per frame or while dragging.
  pending = setTimeout(async () => {
    const frame = stage.value?.querySelector('iframe')
    const hit = frame && await pick(frame, event)
    if (revision === request && hit?.scene === selection.scene) hover.value = hit.layer
  }, 100)
}
function visible(layer: Layer) {
  const time = active.value?.time
  return !layer.hidden && layer.opacity !== 0 && time !== undefined && time >= (layer.start ?? 0)
    && (layer.end == null || time < layer.end || (time === layer.end && layer.end === scene.value?.duration))
}
const objects = studio.objects
const selectedLayer = computed(() => scene.value?.layers.find(item => item.id === selection.layer))
const present = computed(() => selectedLayer.value && visible(selectedLayer.value))
watch([() => selection.scene, () => selection.layer, projectRevision, activeKey, present], objects.clear, { flush: 'sync' })
// Bounds are in document coordinates. Read them once at rest, never on playback ticks.
watch([document, activeKey, present, () => selection.scene, () => selection.layer, () => state.value?.playing ? null : active.value?.time], () => {
  const iframe = stage.value?.querySelector('iframe')
  if (iframe && present.value && selection.layer && activeKey.value !== undefined) void objects.load(iframe, selection.scene, selection.layer, activeKey.value)
}, { flush: 'post' })
const objectBox = computed(() => {
  const bounds = objects.current?.bounds
  if (!bounds || state.value?.playing || moved.value) return
  return {
    left: bounds.x * scale.value + 'px', top: bounds.y * scale.value + 'px',
    width: bounds.width * scale.value + 'px', height: bounds.height * scale.value + 'px',
  }
})
const boxes = computed(() => {
  if (!scene.value || !(selection.layer || hover.value)) return []
  return scene.value.layers.filter(layer =>
    (layer.id === selection.layer || (!state.value?.playing && layer.id === hover.value)) && visible(layer)
  ).map(layer => {
    const chosen = layer.id === selection.layer
    const box = chosen && moved.value ? moved.value : boxOf(layer)
    return { layer, box, chosen, locked: locked.has(`${selection.scene}/${layer.id}`) }
  })
})
const styleOf = ({ layer, box, chosen }: (typeof boxes.value)[number]) => ({
  '--label': labelOf(scene.value, layer.id), zIndex: chosen ? 2 : 1, left: `${box.x * scale.value}px`, top: `${box.y * scale.value}px`,
  width: `${box.width * scale.value}px`, height: `${box.height * scale.value}px`, transform: `rotate(${box.rotate}deg) scale(${layer.scale ?? 1})`,
})

const observer = new ResizeObserver(([entry]) => { size.value = entry!.contentRect })
onMounted(() => {
  observer.observe(area.value!)
  studio.mount(stage.value!)
})
onBeforeUnmount(() => { cancelGesture?.(); clearHover(); observer.disconnect() })
watch([studio.document, loading, projectRevision], () => { cancelGesture?.(); clearHover() }, { flush: 'sync' })

/** One pass for both axes, including the visual edges of rotated or scaled layers. */
function edgesOf(box: Box, scale: number) {
  const angle = box.rotate * Math.PI / 180
  const cos = Math.abs(Math.cos(angle)) * scale / 2
  const sin = Math.abs(Math.sin(angle)) * scale / 2
  const w = box.width * cos + box.height * sin
  const h = box.height * cos + box.width * sin
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  return { x: [x - w, x, x + w], y: [y - h, y, y + h] }
}

function snapLines() {
  const { width, height } = document.value
  const lines = { x: [0, width / 2, width], y: [0, height / 2, height] }
  for (const layer of scene.value?.layers ?? []) {
    if (layer.id === selection.layer || !visible(layer)) continue
    const edges = edgesOf(boxOf(layer), layer.scale ?? 1)
    lines.x.push(...edges.x)
    lines.y.push(...edges.y)
  }
  return lines
}

function snap(points: number[], lines: number[], guide: Guides, axis: 'x' | 'y') {
  let delta = 0
  let bestDistance = 7 / scale.value
  for (const line of lines) {
    for (const point of points) {
      const distance = Math.abs(line - point)
      if (distance >= bestDistance) continue
      guide[axis] = line
      delta = line - point
      bestDistance = distance
    }
  }
  return delta
}

const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.rotate === b.rotate

function preview(at: { scene: string; layer: string }, layer: Layer, next: Box, lines: Guides = {}) {
  // Subpixel motion, snapping and Shift can produce the same result across many frames.
  if (guides.value.x !== lines.x || guides.value.y !== lines.y) guides.value = lines
  if (moved.value && sameBox(moved.value, next)) return true
  moved.value = next
  const placement = { ...next, scale: layer.scale, opacity: layer.opacity }
  if (sameBox(next, boxOf(layer))) studio.restorePlacement(at.scene, at.layer, placement)
  else place(at.scene, at.layer, placement)
  return true
}

type Gesture = {
  move(event: PointerEvent): boolean
  commit?(valid: () => boolean): Promise<boolean>
  restore?(): void
}

/** Capture through the hit request, and finalize only on the originating pointer's up. */
async function capture(
  event: PointerEvent,
  prepare: (valid: () => boolean, project: number) => Gesture | undefined | Promise<Gesture | undefined>,
) {
  if (event.button || !event.isPrimary || cancelGesture || loading.value) return
  clearHover()
  const { pointerId } = event
  const project = projectRevision.value
  const target = stage.value!
  let gesture: Gesture | undefined
  let released: PointerEvent | undefined
  let buffered: PointerEvent | undefined
  let applied = event
  let frame: number | undefined
  let queued = false
  const valid = () => cancelGesture === cancel
  // The hit itself may select a layer during prepare. Once ready the gesture
  // belongs to that selection, even if another selection is queued on release.
  const stopWatching = watch([() => selection.scene, () => selection.layer], () => {
    if (gesture) cancel()
  }, { flush: 'sync' })
  function applyMove() {
    if (!gesture || !buffered) return false
    applied = buffered
    buffered = undefined
    return gesture.move(applied)
  }
  function frameMove() {
    frame = undefined
    if (applyMove()) frame = requestAnimationFrame(frameMove)
  }
  function scheduleMove() {
    if (!gesture || !buffered || frame !== undefined || queued) return
    queued = true
    // A pointermove can already be aligned to a frame. Send the first batch
    // after each idle period immediately, then keep only the latest position.
    queueMicrotask(() => {
      queued = false
      if (valid() && !released) frameMove()
    })
  }
  function clearMove() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    buffered = undefined
  }
  function samePosition(a: PointerEvent, b: PointerEvent) {
    return a.clientX === b.clientX && a.clientY === b.clientY && a.altKey === b.altKey && a.shiftKey === b.shiftKey
  }
  function onMove(move: Event) {
    if (!(move instanceof PointerEvent) || move.pointerId !== pointerId || !move.buttons) return
    const previous = buffered ?? applied
    // A frame-aligned pointermove can follow the same raw sample.
    if (move.timeStamp < previous.timeStamp || samePosition(move, previous)) return
    buffered = move
    scheduleMove()
  }
  function onUp(up: PointerEvent) {
    if (up.pointerId !== pointerId) return
    released = up
    release()
    if (gesture) void finish(up)
  }
  function onCancel(interrupted: PointerEvent) {
    if (interrupted.pointerId === pointerId) cancel()
  }
  function onKey(key: KeyboardEvent) {
    if (key.key !== 'Escape') return
    key.preventDefault()
    key.stopPropagation()
    cancel()
  }
  function release() {
    window.removeEventListener('blur', cancel)
    target.removeEventListener('pointerrawupdate', onMove)
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    target.removeEventListener('pointercancel', onCancel)
    target.removeEventListener('lostpointercapture', onCancel)
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId)
  }
  function clear() {
    stopWatching()
    clearMove()
    window.removeEventListener('keydown', onKey, true)
    cancelGesture = undefined
    guides.value = {}
    moved.value = undefined
  }
  function cancel() {
    release()
    if (moved.value) gesture?.restore?.()
    clear()
  }
  async function finish(up: PointerEvent) {
    // Flush the final position even when the next animation frame has not run yet.
    clearMove()
    window.removeEventListener('keydown', onKey, true)
    if (!samePosition(up, applied)) gesture?.move(up)
    guides.value = {}
    if (gesture?.commit) {
      const committed = await gesture.commit(valid)
      if (!committed && moved.value && valid()) gesture.restore?.()
    }
    if (valid()) clear()
  }

  // Keep capture on the stable preview even if a handle disappears during playback.
  target.setPointerCapture(pointerId)
  cancelGesture = cancel
  target.addEventListener('pointerrawupdate', onMove)
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
  target.addEventListener('pointercancel', onCancel)
  target.addEventListener('lostpointercapture', onCancel)
  window.addEventListener('blur', cancel)
  window.addEventListener('keydown', onKey, true)
  gesture = await prepare(valid, project)
  if (!valid()) return
  if (!gesture) return cancel()
  if (released) await finish(released)
  else scheduleMove()
}

function pan(event: PointerEvent, onTap?: () => Promise<boolean>): Gesture {
  const view = viewport.value!
  const { scrollLeft, scrollTop } = view
  let scrolled = false
  return {
    move({ clientX, clientY }) {
      const x = event.clientX - clientX
      const y = event.clientY - clientY
      if (!scrolled && Math.hypot(x, y) < 4) return false
      scrolled = true
      view.scrollTo(scrollLeft + x, scrollTop + y)
      return true
    },
    async commit() {
      if (!scrolled && onTap) return onTap()
      return true
    },
  }
}

function drag(event: PointerEvent, direct?: Layer, edges?: [x: number, y: number]) {
  return capture(event, async (valid, project) => {
    if (panMode.value) return pan(event)
    const frame = stage.value?.querySelector('iframe')
    const revision = selectionRevision
    const before = state.value?.playing ? undefined : state.value?.time
    const at: Hit | null | undefined = direct ? { scene: selection.scene, layer: direct.id } : frame && await pick(frame, event)
    // A hit can arrive after a new selection, a seek or the end of the picked run.
    // Recheck inside the command queue before letting the hit change selection.
    const current = () => valid() && revision === selectionRevision && project === projectRevision.value
      && (before === undefined || before === state.value?.time)
      && (!at || !!direct || !!state.value?.active.some(run => run.scene === at.scene && run.key === at.run))
    if (at === undefined || !current()) return
    if (!at) {
      const args = { scene: selection.scene }
      if (event.pointerType === 'touch' && canPan.value) return pan(event, () => run('select', args, current))
      await run('select', args, current)
      return
    }
    const layer = direct ?? document.value.scenes.find(row => row.id === at.scene)?.layers.find(item => item.id === at.layer)
    if (!layer || layer.hidden) return
    const address = { scene: at.scene, layer: at.layer }
    const sameLayer = selection.scene === at.scene && selection.layer === at.layer
    if (!sameLayer || (at.matches?.length && selection.motion !== null)) {
      if (!await run('select', address, current) || !valid()) return
    }
    if (!direct) {
      const previousRun = activeKey.value
      pickedRun.value = at.run
      if (at.run === undefined || activeKey.value !== at.run) return
      objects.hit(at.matches, event.altKey)
      // A new object may have appeared since this layer was last inspected.
      if (frame && sameLayer && previousRun === at.run && at.matches?.length && !objects.current) {
        void objects.load(frame, at.scene, at.layer, at.run)
      }
    }
    if (locked.has(`${at.scene}/${at.layer}`)) return
    const resolved = scene.value?.layers.find(item => item.id === layer.id)
    return layerDrag(event, resolved ?? layer, address, project, edges)
  })
}

function restorePlacement({ scene, layer }: { scene: string; layer: string }) {
  if (!stage.value?.querySelector('iframe')?.isConnected) return
  const committed = document.value.scenes.find(row => row.id === scene)?.layers.find(item => item.id === layer)
  if (!committed) return
  const current = boxOf(committed)
  const provisional = moved.value
  // A successful commit already applied the provisional geometry in the iframe.
  if (provisional && sameBox(provisional, current)) return
  const { x, y, width, height, rotate, scale, opacity } = committed
  studio.restorePlacement(scene, layer, { x, y, width, height, rotate, scale, opacity })
}

function layerDrag(event: PointerEvent, layer: Layer, at: { scene: string; layer: string }, project: number, edges?: [x: number, y: number]): Gesture {
  const origin = [event.clientX, event.clientY] as const
  const start = boxOf(layer)
  const move = ({ clientX, clientY, altKey, shiftKey }: PointerEvent) => {
    let x = (clientX - origin[0]) / scale.value
    let y = (clientY - origin[1]) / scale.value
    if (!moved.value && Math.hypot(clientX - origin[0], clientY - origin[1]) < 4) return false
    const guide: Guides = {}
    const sticky = magnet.value && !altKey
    let next: Box
    if (!edges) {
      const lock = shiftKey && (Math.abs(x) > Math.abs(y) ? 'y' : 'x')
      next = { ...start, x: start.x + (lock === 'x' ? 0 : x), y: start.y + (lock === 'y' ? 0 : y) }
      if (sticky) {
        const lines = snapLines()
        const points = edgesOf(next, layer.scale ?? 1)
        if (lock !== 'x') next.x += snap(points.x, lines.x, guide, 'x')
        if (lock !== 'y') next.y += snap(points.y, lines.y, guide, 'y')
      }
      if (lock !== 'x') next.x = Math.round(next.x)
      if (lock !== 'y') next.y = Math.round(next.y)
      return preview(at, layer, next, guide)
    } else {
      const angle = -start.rotate * Math.PI / 180
      ;[x, y] = [(x * Math.cos(angle) - y * Math.sin(angle)) / (layer.scale ?? 1), (x * Math.sin(angle) + y * Math.cos(angle)) / (layer.scale ?? 1)]
      next = { ...start }
      const [h, v] = edges
      if (sticky && !start.rotate && (layer.scale ?? 1) === 1) {
        const lines = snapLines()
        if (h) x += snap([(h > 0 ? start.x + start.width : start.x) + x], lines.x, guide, 'x')
        if (v) y += snap([(v > 0 ? start.y + start.height : start.y) + y], lines.y, guide, 'y')
      }
      next.width = h ? Math.max(10, Math.round(start.width + x * h)) : start.width
      next.height = v ? Math.max(10, Math.round(start.height + y * v)) : start.height
      // Preserve the opposite handle's world position as the transform origin moves.
      const dx = (next.width - start.width) / 2
      const dy = (next.height - start.height) / 2
      next.x += (layer.scale ?? 1) * (h * dx * Math.cos(angle) + v * dy * Math.sin(angle)) - dx
      next.y += (layer.scale ?? 1) * (v * dy * Math.cos(angle) - h * dx * Math.sin(angle)) - dy
    }
    // Rounding the transformed origin again would move the fixed handle.
    return preview(at, layer, next, guide)
  }
  return {
    move,
    async commit(valid) {
      if (!moved.value || sameBox(moved.value, start)) return true
      const { x, y, width, height } = moved.value
      return run('update_layer', { ...at, changes: edges ? { x, y, width, height } : { x, y } }, () => valid() && project === projectRevision.value)
    },
    restore: () => restorePlacement(at),
  }
}

function turn(event: PointerEvent, layer: Layer) {
  const rect = (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
  return capture(event, (_, project) => {
    const at = { scene: selection.scene, layer: layer.id }
    const center = [rect.left + rect.width / 2, rect.top + rect.height / 2] as const
    const angleAt = (x: number, y: number) => Math.atan2(y - center[1], x - center[0]) * 180 / Math.PI
    const origin = angleAt(event.clientX, event.clientY)
    return {
      move({ clientX, clientY, altKey, shiftKey }) {
        if (!moved.value && Math.hypot(clientX - event.clientX, clientY - event.clientY) < 4) return false
        let rotate = Math.round((layer.rotate ?? 0) + angleAt(clientX, clientY) - origin)
        rotate = ((rotate + 540) % 360 + 360) % 360 - 180
        if (shiftKey) rotate = Math.round(rotate / 15) * 15
        else if (magnet.value && !altKey && Math.abs(rotate) < 3) rotate = 0
        return preview(at, layer, { ...boxOf(layer), rotate })
      },
      async commit(valid) {
        return !moved.value || moved.value.rotate === (layer.rotate ?? 0) || run('update_layer', { ...at, changes: { rotate: moved.value.rotate || (scene.value?.groups?.some(group => group.layers.includes(layer.id)) ? 0 : null) } }, () => valid() && project === projectRevision.value)
      },
      restore: () => restorePlacement(at),
    }
  })
}

function resizeCanvas(event: Event) {
  const [, width, height] = formats[Number((event.target as HTMLSelectElement).value)]!
  zoom.value = 100
  run('update_document', { changes: { width, height } })
}
const zoomBy = (amount: number) => { zoom.value = Math.min(400, Math.max(25, zoom.value + amount)) }
const handles: Array<[string, number, number]> = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]]
</script>

<template>
  <div class="canvas-panel">
    <Workspace3D v-if="in3D && nativePanel" :key="native.key.value" v-bind="nativePanel"
      :ratio="native.ratio.value" :outside="native.outside.value" :hidden="!!native.layer.value?.hidden"
      :locked="native.isLocked.value" :playing="native.playing.value" :wide="wide"
      @close="native.close" @select="native.select" @edit="native.edit" @seek="native.seek" @error="native.report"
      @auto="autoKey = !autoKey" @help="native.ui.help" @expand="wide = !wide" @toggle="native.ui.toggle" />
    <div v-else class="bar">
      <div v-if="nativeEnabled && !native.ui.embedded" class="workspace-modes">
        <button :aria-pressed="true" :title="native.es.value ? 'Composición' : 'Composition'">2D</button>
        <button :aria-pressed="false" :disabled="native.entering.value || !scene || studio.busy.value" @click="native.enter"
          :title="native.es.value ? 'Editar o añadir una capa 3D' : 'Edit or add a 3D layer'">3D</button>
      </div>
      <div class="canvas-format">
        <span aria-hidden="true"><template v-if="ratio">{{ ratio }}</template><Ratio v-else /><ChevronDown /></span>
        <select :aria-label="t('Formato del lienzo')" :title="t('Formato del lienzo')" :value="format" @change="resizeCanvas">
          <option v-if="format < 0" value="-1">{{ document.width }} × {{ document.height }}</option>
          <option v-for="([name, width, height], i) in formats" :key="name" :value="i">{{ t(name) }} · {{ width }} × {{ height }}</option>
        </select>
      </div>
      <div v-if="!document.background" class="canvas-backdrop">
        <span aria-hidden="true"><i :class="backdrop" /><ChevronDown /></span>
        <select v-model="backdrop" :aria-label="t('Fondo de prueba')" :title="t('Fondo de prueba: no se exporta')"><option v-for="[id, name] in backdrops" :key="id" :value="id">{{ t(name) }}</option></select>
      </div>
      <span class="grow" />
      <button class="icon" :aria-label="t('Cuadrícula')" :title="t('Cuadrícula')" :aria-pressed="grid" @click="grid = !grid"><Grid3X3 /></button>
      <button class="icon" :aria-label="t('Zona segura')" :title="t('Zona segura')" :aria-pressed="safe" @click="safe = !safe"><ScanLine /></button>
      <button class="icon" :aria-label="t('Ajustar a las guías')" :title="t('Ajustar a las guías (Alt para omitir)')" :aria-pressed="magnet" @click="magnet = !magnet"><Magnet /></button>
      <button v-if="canPan" class="icon" :aria-label="t('Desplazar el lienzo')" :title="t('Desplazar el lienzo')" :aria-pressed="panMode" @click="panMode = !panMode"><Hand /></button>
      <i v-else class="gap" />
      <button class="icon" :aria-label="t('Alejar')" :title="t('Alejar')" @click="zoomBy(-25)"><Minus /></button>
      <button class="zoom" :aria-label="t('Ajustar al espacio')" :title="t('Ajustar al espacio')" @click="zoom = 100">{{ Math.round(scale * 100) }}%</button>
      <button class="icon" :aria-label="t('Acercar')" :title="t('Acercar')" @click="zoomBy(25)"><Plus /></button>
      <button class="icon expand" :aria-label="wide ? t('Restaurar el lienzo') : t('Ampliar el lienzo')" :title="wide ? t('Restaurar (Esc)') : t('Ampliar el lienzo')" :aria-pressed="wide" @click="wide = !wide"><Minimize v-if="wide" /><Maximize v-else /></button>
    </div>
    <div v-if="covered && !in3D" class="preparing" role="status">
      {{ native.es.value ? 'Preparando composición…' : 'Preparing composition…' }}
    </div>
    <div ref="viewport" class="viewport" :inert="covered" :class="{ 'pan-mode': panMode, 'behind-3d': covered }" @pointerdown.self="!panMode && run('select', { scene: selection.scene })" @wheel.ctrl.prevent="zoomBy($event.deltaY < 0 ? 10 : -10)">
      <div ref="area" class="area" />
      <div class="canvas" :class="[document.background ? '' : backdrop, { moving: moved }]" :style="{ width: `${document.width * scale}px`, height: `${document.height * scale}px` }" @pointerdown.self="run('select', { scene: selection.scene })">
        <div ref="stage" class="stage" :class="{ movable: hover || moved }" @pointerdown="drag($event)" @pointermove="inspect" @pointerleave="clearHover" />
        <div v-if="grid" class="gridlines" /><div v-if="safe" class="safe" />
        <div v-if="bundle && scene && !scene.layers.length" class="empty">
          <p>{{ t('Escena vacía') }}</p>
          <button v-if="showExamples" @click="emit('examples')"><FolderOpen />{{ t('Explorar ejemplos') }}</button>
          <button @click="emit('library')"><Plus />{{ t('Añadir un bloque') }}</button>
        </div>
        <template v-if="scene && (!state?.playing || selection.layer)">
          <div v-for="item in boxes" :key="item.layer.id" class="box" :class="{ chosen: item.chosen, locked: item.locked }" :aria-label="item.chosen ? t('Mover la capa') : undefined" :style="styleOf(item)">
            <span @pointerdown="drag($event, item.layer)">{{ item.layer.name ?? item.layer.id }}</span>
            <template v-if="item.chosen && !item.locked && !panMode">
              <i v-for="[name, x, y] in item.layer.fitContent ? [] : handles" :key="name" :class="name" :aria-label="t('Cambiar el tamaño {name}', { name })" @pointerdown.stop="drag($event, item.layer, [x, y])" />
              <b :aria-label="t('Girar la capa')" :title="t('Girar (Mayús: de 15 en 15)')" @pointerdown.stop="turn($event, item.layer)" />
            </template>
          </div>
        </template>
        <div v-if="objectBox" class="object-box" :style="objectBox" :data-object="objects.current?.id">
          <span>{{ objects.current?.name }}</span>
        </div>
        <u v-if="guides.x !== undefined" class="x" :style="{ left: `${guides.x * scale}px` }" /><u v-if="guides.y !== undefined" class="y" :style="{ top: `${guides.y * scale}px` }" />
        <output v-if="moved" class="measure">{{ moved.x }}, {{ moved.y }} · {{ moved.width }} × {{ moved.height }}{{ moved.rotate ? ` · ${moved.rotate}°` : '' }}</output>
      </div>
    </div>
  </div>
</template>

<style scoped>
.preparing { flex: auto; display: grid; place-items: center; color: var(--muted) }
.object-box { position: absolute; z-index: 4; pointer-events: none; outline: 1px solid var(--accent); box-shadow: 0 0 0 2px #0006 }
.object-box span { position: absolute; left: -1px; bottom: 100%; padding: 2px 6px; font-size: 12px; white-space: nowrap; background: var(--accent); color: var(--on-accent) }
.stage { touch-action: none }
.stage.movable { cursor: move }
.pan-mode .stage { cursor: grab }
.pan-mode .stage:active { cursor: grabbing }
.box { pointer-events: none }
.box.chosen > * { pointer-events: auto }
.pan-mode .box.chosen > * { pointer-events: none }
.box:not(.chosen) { outline: 1px solid var(--label) }
.box:not(.chosen) > span { display: block }
.canvas-format > span, .canvas-backdrop > span { display: none }
/* Keep native options (including exact dimensions) behind a compact readout. */
@container (max-width: 625px) {
  .canvas-format, .canvas-backdrop { position: relative; flex: none }
  .bar select { position: absolute; inset: 0; width: 100%; height: 100%; min-width: 0; opacity: 0; cursor: pointer }
  .bar div:has(:focus-visible) { outline: 2px solid var(--accent); border-radius: 4px }
  .bar div > span { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0 4px; min-height: 36px; font-variant-numeric: tabular-nums }
  .bar div svg:last-child { width: 13px; color: var(--muted) }
  .canvas-backdrop i { width: 17px; height: 17px; border-radius: 3px; border: 1px solid var(--line-strong) }
  .canvas-backdrop .black { background: black }
  .canvas-backdrop .studio { background: #7d8fa6 }
  .canvas-backdrop .checkers { background-size: 8px 8px }
}
@container (max-width: 365px) {
  .bar { padding-inline: 3px; gap: 0 }
  .bar .icon { width: 31px }
  .bar .gap { margin-inline: 1px }
  .bar .zoom { min-width: 38px }
  .bar div > span { padding-inline: 3px }
}
</style>

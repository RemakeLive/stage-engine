<script setup lang="ts">
import { t, type Message } from './i18n.ts'
import { ChevronDown, Eye, EyeOff, Grid3X3, Ratio, Magnet, Maximize, Minimize, Minus, Plus, ScanLine } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { createTracks, exitLength, sampleTracks, type Layer } from '../../src/index.ts'
import { pick } from './pick.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio, motion, handlesVisible } = defineProps<{ studio: Studio; motion: boolean; handlesVisible: boolean }>()
const emit = defineEmits<{ library: [] }>()
const { document, selection, run, state, locked, place, bundle } = studio
const area = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const size = ref({ width: 1, height: 1 })
const controls = ref(true)
const showBoxes = computed(() => motion ? handlesVisible : controls.value)
const grid = ref(false)
const safe = ref(false)
const magnet = defineModel<boolean>('magnet', { required: true })
const wide = defineModel<boolean>('wide', { required: true })
// Share the title bar on desktop so canvas tools never cover the artwork.
const desktop = matchMedia('(min-width: 1181px)')
const dockTools = ref(desktop.matches)
function setDock() { dockTools.value = desktop.matches }
onMounted(() => desktop.addEventListener('change', setDock))
onBeforeUnmount(() => desktop.removeEventListener('change', setDock))
const zoom = ref(100)
const backdrop = ref('studio')
type Box = { x: number; y: number; width: number; height: number; rotate: number }
const moved = shallowRef<Box>()
const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.rotate === b.rotate
const guides = ref<{ x?: number; y?: number }>({})

const formats: Array<[Message, number, number]> = [['Horizontal', 1920, 1080], ['Vertical', 1080, 1920], ['Cuadrado', 1080, 1080], ['Retrato', 1080, 1350], ['HD', 1280, 720]]
const format = computed(() => formats.findIndex(([, width, height]) => width === document.value.width && height === document.value.height))
const ratio = computed(() => ['16:9', '9:16', '1:1', '4:5', '16:9'][format.value])
const backdrops = [['studio', 'Estudio'], ['checkers', 'Transparente'], ['black', 'Negro'], ['white', 'Blanco'], ['green', 'Croma']] as const

const bleed = computed(() => {
  if (!motion || handlesVisible || zoom.value !== 100 || scene.value?.id !== 'engine') return false
  // Keep the assembly pickable when a panel leaves a very tall or wide viewport.
  const aspect = size.value.width * document.value.height / (size.value.height * document.value.width)
  return aspect >= .75 && aspect <= 1.25
})
const scale = computed(() => {
  const fit = bleed.value ? Math.max : Math.min
  return fit(size.value.width / document.value.width, size.value.height / document.value.height) * zoom.value / 100
})
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const active = computed(() => state.value?.active.findLast(item => item.scene === selection.scene))
const boxOf = (layer: Layer): Box => ({ x: layer.x ?? 0, y: layer.y ?? 0, width: layer.width ?? document.value.width, height: layer.height ?? document.value.height, rotate: layer.rotate ?? 0 })
const hover = ref<string>()
let pending: ReturnType<typeof setTimeout> | undefined
let revision = 0

function clearHover() {
  revision++
  clearTimeout(pending)
  hover.value = undefined
}
function inspect(event: PointerEvent) {
  if (!showBoxes.value || event.buttons || event.pointerType === 'touch' || state.value?.playing) return
  clearHover()
  const request = revision
  // Only probe once after the pointer comes to rest, never per frame or while dragging.
  pending = setTimeout(async () => {
    const frame = stage.value?.querySelector('iframe')
    const hit = frame && await pick(frame, event)
    if (revision === request && hit?.scene === selection.scene) hover.value = hit.layer
  }, 100)
}
function visible(layer: Layer, time: number | undefined, duration?: number | null) {
  return !layer.hidden && layer.opacity !== 0 && time !== undefined && time >= (layer.start ?? 0)
    && (layer.end == null || time < layer.end || (time === layer.end && layer.end === duration))
}
// Keep track generation and scene lookup out of the pointer loop.
const candidates = computed(() => {
  const current = scene.value
  if (!current || !(selection.layer || hover.value)) return []
  return current.layers.filter(layer => layer.id === selection.layer || layer.id === hover.value).map(layer => {
    const motions = layer.motions?.filter(m => (!m.target || m.target === 'root') && (m.properties.x || m.properties.y))
    const tracks = motions?.length ? createTracks(motions).get('root') : undefined
    return { layer, tracks, color: labelOf(current, layer.id), chosen: layer.id === selection.layer }
  })
})
// The player translates the inner root in the layer's local coordinate space.
const positioned = computed(() => {
  if (!candidates.value.length) return []
  const time = active.value?.time
  if (time === undefined) return []
  const duration = scene.value?.duration
  const paused = !state.value?.playing
  return candidates.value.filter(({ layer, chosen }) => (chosen || paused) && visible(layer, time, duration)).map(({ layer, tracks, chosen, color }) => {
    let translate = ''
    if (tracks) {
      const end = Math.min(layer.end ?? Infinity, duration ?? Infinity)
      const clock = { time: time - (layer.start ?? 0), leaving: end === Infinity ? null : time - end + exitLength(layer), steps: [] }
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const axis = (key: string) => {
        const values = tracks.get(key)
        // The public state doesn't expose the time each presentation step began.
        if (!values || values.some(track => typeof track.motion.at === 'number')) return '0px'
        const value = sampleTracks(values, clock, 0, 1, reduced)
        if (typeof value === 'number') return `${value * scale.value}px`
        if (value && /^[-+]?[\d.]+%$/.test(value)) return value
        if (value && /^[-+]?[\d.]+px$/.test(value)) return `${parseFloat(value) * scale.value}px`
        return '0px'
      }
      translate = ` translate(${axis('x')}, ${axis('y')})`
    }
    return { layer, chosen, color, translate, locked: locked.has(`${selection.scene}/${layer.id}`) }
  })
})
const boxes = computed(() => positioned.value.map(item => ({
  ...item, box: item.chosen && moved.value ? moved.value : boxOf(item.layer),
})))
const styleOf = ({ layer, box, chosen, translate, color }: (typeof boxes.value)[number]) => ({
  '--label': color, zIndex: chosen ? 2 : 1, left: `${box.x * scale.value}px`, top: `${box.y * scale.value}px`,
  width: `${box.width * scale.value}px`, height: `${box.height * scale.value}px`, transform: `rotate(${box.rotate}deg) scale(${layer.scale ?? 1})${translate}`,
})

const observer = new ResizeObserver(([entry]) => { size.value = entry!.contentRect })
onMounted(() => {
  observer.observe(area.value!)
  studio.mount(stage.value!)
})
onBeforeUnmount(() => { cancelDrag?.(); clearHover(); observer.disconnect() })

/** Cache the alignment targets for this gesture. Moving the pointer only
 * scans the numbers, without sorting candidate pairs or cloning layers. */
function alignment(sceneId: string, layerId: string) {
  const { width, height, scenes } = document.value
  const lines = { x: [0, width / 2, width], y: [0, height / 2, height] }
  const time = state.value?.active.findLast(item => item.scene === sceneId)?.time
  const current = scenes.find(row => row.id === sceneId)
  for (const layer of current?.layers ?? []) {
    if (layer.id === layerId || !visible(layer, time, current?.duration)) continue
    const box = boxOf(layer)
    lines.x.push(box.x, box.x + box.width / 2, box.x + box.width)
    lines.y.push(box.y, box.y + box.height / 2, box.y + box.height)
  }
  return lines
}

function snap(lines: number[], points: number[], axis: 'x' | 'y') {
  let distance = 7 / scale.value
  let delta = 0
  for (const line of lines) {
    for (const point of points) {
      if (Math.abs(line - point) >= distance) continue
      delta = line - point
      distance = Math.abs(delta)
      guides.value[axis] = line
    }
  }
  return delta
}

type Handle = [x: number, y: number] | 'rotate'
let cancelDrag: (() => void) | undefined

async function drag(event: PointerEvent, direct?: Layer, handle?: Handle) {
  if (event.button || !event.isPrimary || !stage.value) return
  cancelDrag?.()
  clearHover()
  const target = stage.value
  const before = document.value
  const { pointerId, clientX: ox, clientY: oy } = event
  const rect = handle === 'rotate' ? (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect() : undefined
  const controller = new AbortController()
  const { signal } = controller
  let frame = 0
  let latest: PointerEvent | undefined
  let released = false
  let preview: ((move: PointerEvent) => void) | undefined
  let finish: ((commit: boolean) => void) | undefined

  function flush() {
    if (latest && preview) preview(latest)
    latest = undefined
    frame = 0
  }
  function stop(commit: boolean) {
    controller.abort()
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId)
    cancelAnimationFrame(frame)
    cancelDrag = undefined
    if (commit) flush()
    finish?.(commit)
  }
  function cancel() { stop(false) }
  cancelDrag = cancel
  // Capture on a stable element, even when the handles disappear during playback.
  target.setPointerCapture(pointerId)
  target.addEventListener('pointermove', move => {
    if (move.pointerId !== pointerId || !move.buttons) return
    latest = move
    if (!preview || frame) return
    // The first move is immediate. Coalesce only additional moves before paint.
    flush()
    frame = requestAnimationFrame(flush)
  }, { signal })
  target.addEventListener('pointerup', up => {
    if (up.pointerId !== pointerId) return
    latest = up
    released = true
    if (preview) stop(true)
  }, { signal })
  target.addEventListener('lostpointercapture', lost => {
    if (lost.pointerId === pointerId && !released) cancel()
  }, { signal })
  target.addEventListener('pointercancel', e => { if (e.pointerId === pointerId) cancel() }, { signal })
  window.addEventListener('blur', cancel, { signal })
  window.addEventListener('keydown', e => { if (e.key === 'Escape') cancel() }, { signal })

  const iframe = target.querySelector('iframe')
  const at = direct ? { scene: selection.scene, layer: direct.id } : iframe ? await pick(iframe, event) : undefined
  if (signal.aborted) return
  if (!target.isConnected || before !== document.value || at === undefined) return cancel()
  if (!at) {
    cancel()
    return run('select', { scene: selection.scene })
  }
  const layer = direct ?? before.scenes.find(row => row.id === at.scene)?.layers.find(item => item.id === at.layer)
  if (!layer || layer.hidden) return cancel()
  if (selection.scene !== at.scene || selection.layer !== at.layer) {
    run('select', motion && layer.motions?.length ? { ...at, motion: 0 } : at)
  }
  if (locked.has(`${at.scene}/${at.layer}`)) return cancel()

  const start = boxOf(layer)
  const factor = layer.scale ?? 1
  const angle = -start.rotate * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const bearing = (x: number, y: number) => Math.atan2(y - rect!.top - rect!.height / 2, x - rect!.left - rect!.width / 2) * 180 / Math.PI
  const origin = rect ? bearing(ox, oy) : 0
  let lines: ReturnType<typeof alignment> | undefined
  let last = start
  const show = (box: Box) => {
    // Sending an entire layer here would clone props and keyframes for every sample.
    place(at.scene, at.layer, { ...box, scale: layer.scale, opacity: layer.opacity })
  }
  preview = ({ clientX, clientY, altKey, shiftKey }) => {
    if (before !== document.value) return
    let x = (clientX - ox) / scale.value
    let y = (clientY - oy) / scale.value
    if (last === start && Math.hypot(clientX - ox, clientY - oy) < 4) return
    guides.value = {}
    const sticky = magnet.value && !altKey && handle !== 'rotate'
    if (sticky) lines ??= alignment(at.scene, at.layer)
    const next = { ...start }
    if (handle === 'rotate') {
      const rotate = Math.round(start.rotate + bearing(clientX, clientY) - origin)
      next.rotate = ((rotate + 540) % 360 + 360) % 360 - 180
      if (shiftKey) next.rotate = Math.round(next.rotate / 15) * 15
      else if (magnet.value && Math.abs(next.rotate) < 3) next.rotate = 0
    } else if (!handle) {
      const horizontal = !shiftKey || Math.abs(x) > Math.abs(y)
      const vertical = !shiftKey || !horizontal
      if (horizontal) next.x += x
      if (vertical) next.y += y
      if (sticky && lines) {
        if (horizontal) next.x += snap(lines.x, [next.x, next.x + next.width / 2, next.x + next.width], 'x')
        if (vertical) next.y += snap(lines.y, [next.y, next.y + next.height / 2, next.y + next.height], 'y')
      }
    } else {
      ;[x, y] = [(x * cos - y * sin) / factor, (x * sin + y * cos) / factor]
      const [h, v] = handle
      if (sticky && lines && !start.rotate && factor === 1) {
        if (h) x += snap(lines.x, [(h > 0 ? start.x + start.width : start.x) + x], 'x')
        if (v) y += snap(lines.y, [(v > 0 ? start.y + start.height : start.y) + y], 'y')
      }
      next.width = Math.max(10, start.width + x * h)
      next.height = Math.max(10, start.height + y * v)
      // Preserve the opposite handle's world position as the transform origin moves.
      const dx = (next.width - start.width) / 2
      const dy = (next.height - start.height) / 2
      next.x += factor * (h * dx * cos + v * dy * sin) - dx
      next.y += factor * (v * dy * cos - h * dx * sin) - dy
    }
    const box = handle === 'rotate' ? next : {
      ...next, x: Math.round(next.x), y: Math.round(next.y),
      width: handle ? Math.round(next.width) : next.width, height: handle ? Math.round(next.height) : next.height,
    }
    if (sameBox(last, box)) return
    last = box
    moved.value = box
    show(box)
  }
  finish = async commit => {
    guides.value = {}
    if (last === start) return
    const { x, y, width, height, rotate } = last
    const changes = handle === 'rotate' ? { rotate: rotate || null } : handle ? { x, y, width, height } : { x, y }
    if (commit && before === document.value && !sameBox(start, last)) commit = await run('update_layer', { ...at, changes })
    if (moved.value === last) {
      if (!commit && before === document.value) show(start)
      moved.value = undefined
    }
  }
  if (released) stop(true)
  else flush()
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
  <div class="canvas-panel" :class="{ bleed }">
    <Teleport defer to="#canvas-tools" :disabled="wide || !dockTools">
    <div v-show="!motion" class="bar" :inert="studio.loading.value">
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
      <button class="icon" :aria-label="t('Controles de selección')" :title="t('Controles de selección')" :aria-pressed="controls" @click="controls = !controls"><Eye v-if="controls" /><EyeOff v-else /></button>
      <button class="icon" :aria-label="t('Cuadrícula')" :title="t('Cuadrícula')" :aria-pressed="grid" @click="grid = !grid"><Grid3X3 /></button>
      <button class="icon" :aria-label="t('Zona segura')" :title="t('Zona segura')" :aria-pressed="safe" @click="safe = !safe"><ScanLine /></button>
      <button class="icon" :aria-label="t('Ajustar a las guías')" :title="t('Ajustar a las guías (Alt para omitir)')" :aria-pressed="magnet" @click="magnet = !magnet"><Magnet /></button>
      <i class="gap" />
      <button class="icon" :aria-label="t('Alejar')" :title="t('Alejar')" @click="zoomBy(-25)"><Minus /></button>
      <button class="zoom" :aria-label="t('Ajustar al espacio')" :title="t('Ajustar al espacio')" @click="zoom = 100">{{ Math.round(scale * 100) }}%</button>
      <button class="icon" :aria-label="t('Acercar')" :title="t('Acercar')" @click="zoomBy(25)"><Plus /></button>
      <button class="icon expand" :aria-label="wide ? t('Restaurar el lienzo') : t('Ampliar el lienzo')" :title="wide ? t('Restaurar (Esc)') : t('Ampliar el lienzo')" :aria-pressed="wide" @click="wide = !wide"><Minimize v-if="wide" /><Maximize v-else /></button>
    </div>
    </Teleport>
    <div class="viewport" @pointerdown.self="run('select', { scene: selection.scene })" @wheel.ctrl.prevent="zoomBy($event.deltaY < 0 ? 10 : -10)">
      <div ref="area" class="area" />
      <div class="canvas" :class="[document.background ? '' : backdrop, { moving: moved }]" :style="{ width: `${document.width * scale}px`, height: `${document.height * scale}px` }" @pointerdown.self="run('select', { scene: selection.scene })">
        <div ref="stage" class="stage" :class="{ movable: hover || moved }" @pointerdown="drag($event)" @pointermove="inspect" @pointerleave="clearHover" />
        <div v-if="grid" class="gridlines" /><div v-if="safe" class="safe" />
        <div v-if="bundle && scene && !scene.layers.length" class="empty"><p>{{ t('Escena vacía') }}</p><button @click="emit('library')"><Plus />{{ t('Añadir un bloque') }}</button></div>
        <template v-if="showBoxes && scene && (!state?.playing || selection.layer)">
          <div v-for="item in boxes" :key="item.layer.id" class="box" :class="{ chosen: item.chosen, locked: item.locked }" :aria-label="item.chosen ? t('Mover la capa') : undefined" :style="styleOf(item)">
            <span @pointerdown="drag($event, item.layer)">{{ item.layer.name ?? item.layer.id }}</span>
            <template v-if="item.chosen && !item.locked">
              <i v-for="[name, x, y] in handles" :key="name" :class="name" :aria-label="t('Cambiar el tamaño {name}', { name })" @pointerdown.stop="drag($event, item.layer, [x, y])" />
              <b :aria-label="t('Girar la capa')" :title="t('Girar (Mayús: de 15 en 15)')" @pointerdown.stop="drag($event, item.layer, 'rotate')" />
            </template>
          </div>
        </template>
        <u v-if="guides.x !== undefined" class="x" :style="{ left: `${guides.x * scale}px` }" /><u v-if="guides.y !== undefined" class="y" :style="{ top: `${guides.y * scale}px` }" />
        <output v-if="moved" class="measure">{{ moved.x }}, {{ moved.y }} · {{ moved.width }} × {{ moved.height }}{{ moved.rotate ? ` · ${moved.rotate}°` : '' }}</output>
      </div>
    </div>
  </div>
</template>

<style scoped>
.stage { touch-action: none }
.stage.movable { cursor: move }
.box { pointer-events: none }
.box.chosen > * { pointer-events: auto }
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

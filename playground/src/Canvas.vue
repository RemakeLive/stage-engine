<script setup lang="ts">
import { t, type Message } from './i18n.ts'
import { ChevronDown, Grid3X3, Ratio, Magnet, Maximize, Minimize, Minus, Plus, ScanLine } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Layer } from '../../src/index.ts'
import { pick } from './pick.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const emit = defineEmits<{ library: [] }>()
const { document, selection, run, state, locked, place, bundle } = studio
const area = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const size = ref({ width: 1, height: 1 })
const grid = ref(false)
const safe = ref(false)
const magnet = ref(true)
const wide = defineModel<boolean>('wide', { required: true })
const zoom = ref(100)
const backdrop = ref('studio')
type Box = { x: number; y: number; width: number; height: number; rotate: number }
const moved = ref<Box>()
const guides = ref<{ x: number[]; y: number[] }>({ x: [], y: [] })

const formats: Array<[Message, number, number]> = [['Horizontal', 1920, 1080], ['Vertical', 1080, 1920], ['Cuadrado', 1080, 1080], ['Retrato', 1080, 1350], ['HD', 1280, 720]]
const format = computed(() => formats.findIndex(([, width, height]) => width === document.value.width && height === document.value.height))
const ratio = computed(() => ['16:9', '9:16', '1:1', '4:5', '16:9'][format.value])
const backdrops = [['studio', 'Estudio'], ['checkers', 'Transparente'], ['black', 'Negro'], ['white', 'Blanco'], ['green', 'Croma']] as const

const scale = computed(() => (Math.min(size.value.width / document.value.width, size.value.height / document.value.height) * zoom.value) / 100)
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const active = computed(() => state.value?.active.findLast(item => item.scene === selection.scene))
const boxOf = (layer: Layer): Box => ({ x: layer.x ?? 0, y: layer.y ?? 0, width: layer.width ?? document.value.width, height: layer.height ?? document.value.height, rotate: layer.rotate ?? 0 })
const hover = ref<string>()
let pending: ReturnType<typeof setTimeout> | undefined
let revision = 0
let gesture = 0
function clearHover() {
  revision++
  clearTimeout(pending)
  hover.value = undefined
}
function inspect(event: PointerEvent) {
  clearHover()
  if (event.buttons || event.pointerType === 'touch' || state.value?.playing) return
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
onBeforeUnmount(() => { clearHover(); observer.disconnect() })

/** Distance to the closest edge or centre of the canvas and of the other layers. */
function snap(points: number[], axis: 'x' | 'y') {
  const length = axis === 'x' ? 'width' : 'height'
  const others = (scene.value?.layers ?? []).filter(layer => layer.id !== selection.layer && visible(layer)).map(boxOf)
  const lines = [0, document.value[length] / 2, document.value[length], ...others.flatMap(box => [box[axis], box[axis] + box[length] / 2, box[axis] + box[length]])]
  const near = lines.flatMap(line => points.map(point => ({ line, delta: line - point }))).filter(({ delta }) => Math.abs(delta) * scale.value < 7).sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))[0]
  guides.value[axis] = near ? [near.line] : []
  return near?.delta ?? 0
}

async function drag(event: PointerEvent, direct?: Layer, edges?: [x: number, y: number]) {
  if (event.button || !event.isPrimary) return
  clearHover()
  const current = ++gesture
  // Keep capture on the stable preview even if a handle disappears during playback.
  const target = stage.value!
  const origin = [event.clientX, event.clientY] as const
  target.setPointerCapture(event.pointerId)
  let at = { scene: selection.scene, layer: direct?.id ?? '' }
  let buffered: PointerEvent | undefined
  if (!direct) {
    const frame = stage.value?.querySelector('iframe')
    if (!frame) return
    const before = document.value
    const buffer = (move: PointerEvent) => { if (move.pointerId === event.pointerId && move.buttons) buffered = move }
    target.addEventListener('pointermove', buffer)
    const hit = await pick(frame, event)
    target.removeEventListener('pointermove', buffer)
    if (!target.isConnected || before !== document.value || current !== gesture || hit === undefined) return
    if (!hit) return run('select', { scene: selection.scene })
    at = hit
  }
  const layer = direct ?? document.value.scenes.find(row => row.id === at.scene)?.layers.find(item => item.id === at.layer)
  if (!layer || layer.hidden) return
  if (selection.scene !== at.scene || selection.layer !== at.layer) run('select', at)
  if (locked.has(`${at.scene}/${at.layer}`)) return
  const start = boxOf(layer)
  const move = ({ clientX, clientY, altKey, shiftKey }: PointerEvent) => {
    let x = (clientX - origin[0]) / scale.value
    let y = (clientY - origin[1]) / scale.value
    if (!moved.value && Math.hypot(clientX - origin[0], clientY - origin[1]) < 4) return
    guides.value = { x: [], y: [] }
    const sticky = magnet.value && !altKey
    let next: Box
    if (!edges) {
      if (shiftKey) Math.abs(x) > Math.abs(y) ? (y = 0) : (x = 0)
      next = { ...start, x: start.x + x, y: start.y + y }
      if (sticky) {
        next.x += snap([next.x, next.x + next.width / 2, next.x + next.width], 'x')
        next.y += snap([next.y, next.y + next.height / 2, next.y + next.height], 'y')
      }
    } else {
      const angle = -start.rotate * Math.PI / 180
      ;[x, y] = [(x * Math.cos(angle) - y * Math.sin(angle)) / (layer.scale ?? 1), (x * Math.sin(angle) + y * Math.cos(angle)) / (layer.scale ?? 1)]
      next = { ...start }
      const [h, v] = edges
      if (sticky && !start.rotate && (layer.scale ?? 1) === 1) {
        if (h) x += snap([(h > 0 ? start.x + start.width : start.x) + x], 'x')
        if (v) y += snap([(v > 0 ? start.y + start.height : start.y) + y], 'y')
      }
      next.width = Math.max(10, start.width + x * h)
      next.height = Math.max(10, start.height + y * v)
      // Preserve the opposite handle's world position as the transform origin moves.
      const dx = (next.width - start.width) / 2
      const dy = (next.height - start.height) / 2
      next.x += (layer.scale ?? 1) * (h * dx * Math.cos(angle) + v * dy * Math.sin(angle)) - dx
      next.y += (layer.scale ?? 1) * (v * dy * Math.cos(angle) - h * dx * Math.sin(angle)) - dy
    }
    moved.value = { ...next, x: Math.round(next.x), y: Math.round(next.y), width: Math.round(next.width), height: Math.round(next.height) }
    show()
  }
  const show = () => {
    const { x, y, width, height, rotate } = moved.value!
    place(at.scene, at.layer, { ...layer, x, y, width, height, rotate })
  }
  const finish = async () => {
    target.removeEventListener('pointermove', move)
    guides.value = { x: [], y: [] }
    if (moved.value) {
      const { x, y, width, height } = moved.value
      await run('update_layer', { ...at, changes: edges ? { x, y, width, height } : { x, y } })
    }
    moved.value = undefined
  }
  if (buffered) move(buffered)
  if (!target.hasPointerCapture(event.pointerId)) return finish()
  target.addEventListener('pointermove', move)
  target.addEventListener('lostpointercapture', finish, { once: true })
}

function turn(event: PointerEvent, layer: Layer) {
  if (event.button || !event.isPrimary) return
  gesture++
  const target = stage.value!
  const rect = (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
  const at = { scene: selection.scene, layer: layer.id }
  const center = [rect.left + rect.width / 2, rect.top + rect.height / 2] as const
  const angleAt = (x: number, y: number) => Math.atan2(y - center[1], x - center[0]) * 180 / Math.PI
  const origin = angleAt(event.clientX, event.clientY)
  target.setPointerCapture(event.pointerId)
  const move = ({ clientX, clientY, shiftKey }: PointerEvent) => {
    let rotate = Math.round((layer.rotate ?? 0) + angleAt(clientX, clientY) - origin)
    rotate = ((rotate + 540) % 360 + 360) % 360 - 180
    if (shiftKey) rotate = Math.round(rotate / 15) * 15
    else if (magnet.value && Math.abs(rotate) < 3) rotate = 0
    moved.value = { ...boxOf(layer), rotate }
    place(at.scene, at.layer, { ...layer, rotate })
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('lostpointercapture', async () => {
    target.removeEventListener('pointermove', move)
    if (moved.value) await run('update_layer', { ...at, changes: { rotate: moved.value.rotate || null } })
    moved.value = undefined
  }, { once: true })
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
    <div class="bar">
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
      <i class="gap" />
      <button class="icon" :aria-label="t('Alejar')" :title="t('Alejar')" @click="zoomBy(-25)"><Minus /></button>
      <button class="zoom" :aria-label="t('Ajustar al espacio')" :title="t('Ajustar al espacio')" @click="zoom = 100">{{ Math.round(scale * 100) }}%</button>
      <button class="icon" :aria-label="t('Acercar')" :title="t('Acercar')" @click="zoomBy(25)"><Plus /></button>
      <button class="icon expand" :aria-label="wide ? t('Restaurar el lienzo') : t('Ampliar el lienzo')" :title="wide ? t('Restaurar (Esc)') : t('Ampliar el lienzo')" :aria-pressed="wide" @click="wide = !wide"><Minimize v-if="wide" /><Maximize v-else /></button>
    </div>
    <div class="viewport" @pointerdown.self="run('select', { scene: selection.scene })" @wheel.ctrl.prevent="zoomBy($event.deltaY < 0 ? 10 : -10)">
      <div ref="area" class="area" />
      <div class="canvas" :class="[document.background ? '' : backdrop, { moving: moved }]" :style="{ width: `${document.width * scale}px`, height: `${document.height * scale}px` }" @pointerdown.self="run('select', { scene: selection.scene })">
        <div ref="stage" class="stage" :class="{ movable: hover || moved }" @pointerdown="drag($event)" @pointermove="inspect" @pointerleave="clearHover" />
        <div v-if="grid" class="gridlines" /><div v-if="safe" class="safe" />
        <div v-if="bundle && scene && !scene.layers.length" class="empty"><p>{{ t('Escena vacía') }}</p><button @click="emit('library')"><Plus />{{ t('Añadir un bloque') }}</button></div>
        <template v-if="scene && (!state?.playing || selection.layer)">
          <div v-for="item in boxes" :key="item.layer.id" class="box" :class="{ chosen: item.chosen, locked: item.locked }" :aria-label="item.chosen ? t('Mover la capa') : undefined" :style="styleOf(item)">
            <span @pointerdown="drag($event, item.layer)">{{ item.layer.name ?? item.layer.id }}</span>
            <template v-if="item.chosen && !item.locked">
              <i v-for="[name, x, y] in handles" :key="name" :class="name" :aria-label="t('Cambiar el tamaño {name}', { name })" @pointerdown.stop="drag($event, item.layer, [x, y])" />
              <b :aria-label="t('Girar la capa')" :title="t('Girar (Mayús: de 15 en 15)')" @pointerdown.stop="turn($event, item.layer)" />
            </template>
          </div>
        </template>
        <u v-for="x in guides.x" :key="`x${x}`" class="x" :style="{ left: `${x * scale}px` }" /><u v-for="y in guides.y" :key="`y${y}`" class="y" :style="{ top: `${y * scale}px` }" />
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

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { t, type Message } from './i18n.ts'

const props = defineProps<{
  code: boolean; main: boolean; collapsed: boolean; hideLeft: boolean; hideSide: boolean
  bottom: 'time' | 'signals' | 'audio'
}>()
const root = ref<HTMLElement>()
const viewport = ref({ width: innerWidth, height: innerHeight })
const storage = 'stage-engine:panels'
type Panel = 'rail' | 'inspector' | 'code' | 'preview' | `${'phone' | 'drawer'}-${typeof props.bottom}`
type Sizes = Partial<Record<Panel, number>>
const sizes = ref<Sizes>({})
try {
  const saved = JSON.parse(localStorage.getItem(storage) ?? 'null')
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) sizes.value = saved
} catch { /* Storage is optional, including in opaque frames. */ }

function persist() {
  try { localStorage.setItem(storage, JSON.stringify(sizes.value)) } catch { /* Session only. */ }
}

const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)))
function size(panel: Panel, fallback: number, min: number, max: number) {
  const saved = sizes.value[panel]
  return { panel, min, max, value: clamp(saved !== undefined && Number.isFinite(saved) ? saved : fallback, min, max) }
}

const layout = computed(() => {
  const { width, height } = viewport.value
  const mobile = width <= 900
  const shortLandscape = mobile && width > height && height <= 500
  const compact = width <= 1180
  // Reserve the canvas and both grid gaps. Shrinking the window must not
  // overwrite preferred widths, including the separate one for source code.
  const minRail = 212
  const minSide = 296
  const available = Math.max(minRail + minSide, width - 360 - 2)
  const side = props.code
    ? size('code', clamp(width * .34, 320, 680), minSide, available - minRail)
    : size('inspector', compact ? minSide : 320, minSide, available - minRail)
  const rail = size('rail', compact ? minRail : 244, minRail, available - side.value)
  side.max = available - rail.value
  // Leave space for top bar, transport, mobile navigation and a usable canvas.
  const drawer = mobile
    ? size(`phone-${props.bottom}`, clamp(height * .26, 130, 300), 112, Math.max(112, height - 398))
    : size(`drawer-${props.bottom}`, height <= 680 ? 132 : clamp(height * .21, 156, 290), 112, Math.max(112, height - 346))
  const preview = size('preview', Math.min(height * .38, width * .5625 + 46), 150, Math.max(150, height - 360))
  return { rail, side, drawer, preview, mobile, shortLandscape, height }
})

// Keep the per-frame resize work local to the separators and the CSS grid.
watchEffect(() => {
  const style = root.value?.parentElement?.style
  if (!style) return
  const { rail, side, drawer, preview } = layout.value
  style.setProperty('--rail', rail.value + 'px')
  style.setProperty('--inspector', side.value + 'px')
  style.setProperty('--drawer', drawer.value + 'px')
  style.setProperty('--preview', preview.value + 'px')
})

const labels = {
  rail: 'Ancho del panel de contenido', side: 'Ancho del inspector',
  drawer: 'Altura del panel inferior', preview: 'Altura del lienzo',
} as const satisfies Record<string, Message>
type Edge = keyof typeof labels
const edges = computed(() => {
  const { mobile, shortLandscape, height, drawer } = layout.value
  const result: Edge[] = []
  if (!mobile && !props.hideLeft) result.push('rail')
  if (!mobile && !props.hideSide) result.push('side')
  if (mobile && !props.main) return height >= 700 ? ['preview'] as const : result
  if (!props.collapsed && !shortLandscape && drawer.max > drawer.min) result.push('drawer')
  return result
})
const targets = { rail: 'content-panel', side: 'inspector-panel', drawer: 'bottom-panel', preview: 'canvas-panel' }
const vertical = (edge: Edge) => edge === 'rail' || edge === 'side'
const direction = (edge: Edge) => edge === 'rail' || edge === 'preview' ? 1 : -1
const point = (edge: Edge, event: PointerEvent) => vertical(edge) ? event.clientX : event.clientY
type Drag = { id: number; edge: Edge; start: number; value: number; saved: Sizes }
const drag = ref<Drag>()

function adjust(edge: Edge, value: number) {
  const { panel, min, max } = layout.value[edge]
  sizes.value[panel] = clamp(value, min, max)
}
function reset(edge: Edge) {
  delete sizes.value[layout.value[edge].panel]
  persist()
}
function start(edge: Edge, event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || drag.value) return
  const divider = event.currentTarget as HTMLElement
  event.preventDefault()
  divider.focus({ preventScroll: true })
  divider.setPointerCapture(event.pointerId)
  drag.value = { id: event.pointerId, edge, start: point(edge, event), value: layout.value[edge].value, saved: { ...sizes.value } }
}
function move(event: PointerEvent) {
  const active = drag.value
  if (!active || event.pointerId !== active.id) return
  const { edge, value, start } = active
  adjust(edge, value + direction(edge) * (point(edge, event) - start))
}
function finish(event: PointerEvent) {
  if (drag.value?.id !== event.pointerId) return
  move(event)
  drag.value = undefined
  persist()
}
function cancel() {
  if (drag.value) sizes.value = drag.value.saved
  drag.value = undefined
}
function keyboard(edge: Edge, event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { key } = event
  if (!['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', 'Escape'].includes(key)) return
  event.stopPropagation()
  event.preventDefault()
  const { min, max, value } = layout.value[edge]
  const forward = vertical(edge) ? 'ArrowRight' : 'ArrowDown'
  const step = (event.shiftKey ? 40 : 8) * direction(edge)
  if (key === 'Escape') return cancel()
  if (drag.value) return
  if (key === 'Enter') return reset(edge)
  if (key === 'Home') adjust(edge, min)
  else if (key === 'End') adjust(edge, max)
  else if (key === forward) adjust(edge, value + step)
  else if (key === (vertical(edge) ? 'ArrowLeft' : 'ArrowUp')) adjust(edge, value - step)
  else return
  persist()
}
function resize() {
  cancel()
  viewport.value = { width: innerWidth, height: innerHeight }
}
watch(props, cancel)
onMounted(() => {
  addEventListener('resize', resize)
  addEventListener('blur', cancel)
})
onBeforeUnmount(() => {
  removeEventListener('resize', resize)
  removeEventListener('blur', cancel)
})
</script>

<template>
  <div ref="root" class="dividers">
    <div v-for="edge in edges" :key="edge" class="divider" :class="['divider-' + edge, { dragging: drag?.edge === edge }]"
      role="separator" tabindex="0" :aria-controls="targets[edge]"
      :aria-label="t(edge === 'side' && code ? 'Ancho del editor de código' : labels[edge])"
      :aria-orientation="vertical(edge) ? 'vertical' : 'horizontal'"
      :aria-valuemin="layout[edge].min" :aria-valuemax="layout[edge].max" :aria-valuenow="layout[edge].value"
      :aria-valuetext="layout[edge].value + ' px'" :title="t('Arrastra o usa las flechas para ajustar. Doble clic o Intro para restablecer.')"
      @pointerdown="start(edge, $event)" @pointermove="move" @pointerup="finish" @pointercancel="cancel"
      @lostpointercapture="cancel" @keydown="keyboard(edge, $event)" @dblclick="reset(edge)" />
  </div>
</template>

<style scoped>
.dividers { display: contents }
.divider { z-index: 395; touch-action: none; user-select: none; display: grid; place-items: center; outline: none }
.divider[aria-orientation=vertical] { width: 10px; cursor: col-resize }
.divider[aria-orientation=horizontal] { height: 10px; cursor: row-resize }
.divider-rail { grid-area: left; justify-self: end; translate: 55% 0 }
.divider-side { grid-area: side; justify-self: start; translate: -55% 0 }
.divider-drawer { grid-area: dock; align-self: start; translate: 0 -55% }
.divider-preview { grid-area: canvas; align-self: end; translate: 0 55% }
.divider::after { content: ''; background: var(--line-strong); border-radius: 4px }
.divider[aria-orientation=vertical]::after { width: 3px; height: 34px }
.divider[aria-orientation=horizontal]::after { height: 3px; width: 34px }
.divider:is(:hover, :focus-visible, .dragging)::after { background: var(--accent) }
.divider[aria-orientation=vertical]:is(:hover, :focus-visible, .dragging)::after { height: 100% }
.divider[aria-orientation=horizontal]:is(:hover, :focus-visible, .dragging)::after { width: 100% }
@media (pointer: coarse) {
  .divider[aria-orientation=horizontal] { height: 20px }
  .divider[aria-orientation=vertical] { width: 18px }
}
</style>

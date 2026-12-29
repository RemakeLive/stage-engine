<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { parseEasing } from '../../src/index.ts'
import { t } from './i18n.ts'

const { ease, progress, fixed, overridden } = defineProps<{ ease: string; progress: number; fixed: boolean; overridden: boolean }>()
const emit = defineEmits<{ change: [ease: string | undefined | ((ease: string) => string)] }>()
const names = ['X1', 'Y1', 'X2', 'Y2']
const controls = (source: string) => source.startsWith('cubic-bezier(') ? source.slice(13, -1).split(',').map(Number) : null
const handles = computed(() => controls(ease))
const drag = shallowRef<{ pointer: number; index: number; box: DOMRect; bounds: number[]; values: number[] }>()
const points = computed(() => drag.value?.values ?? handles.value)
const bezier = (values: number[]) => 'cubic-bezier(' + values.join(', ') + ')'
const curve = computed(() => parseEasing(drag.value ? bezier(drag.value.values) : ease)!)
const samples = computed(() => Array.from({ length: 101 }, (_, i) => curve.value(i / 100)))
// Reserve space on both sides of the unit square for undershoot and overshoot.
// Freeze this range during a drag to keep the pointer in the same coordinate system.
const bounds = computed(() => {
  const values = handles.value ? [handles.value[1]!, handles.value[3]!] : samples.value
  return [Math.min(-.45, ...values) - .1, Math.max(1.45, ...values) + .1]
})
const x = (value: number) => 12 + 216 * value
const y = (value: number) => {
  const [lo, hi] = bounds.value as [number, number]
  return 8 + 116 * (hi - value) / (hi - lo)
}
const line = computed(() => samples.value.map((n, i) => [x(i / 100), y(n)].join(',')).join(' '))
function begin(event: PointerEvent, index: number) {
  if (!handles.value || drag.value || fixed || event.button || !event.isPrimary) return
  const el = event.currentTarget as SVGCircleElement
  el.setPointerCapture(event.pointerId)
  drag.value = { pointer: event.pointerId, index, box: el.ownerSVGElement!.getBoundingClientRect(), bounds: bounds.value, values: handles.value }
}
function move(event: PointerEvent) {
  const active = drag.value
  if (!active || active.pointer !== event.pointerId) return
  const { box, values, index } = active
  const next = values.slice()
  const [lo, hi] = active.bounds as [number, number]
  next[index] = Math.max(0, Math.min(1, +((((event.clientX - box.left) / box.width) * 240 - 12) / 216).toFixed(3)))
  next[index + 1] = +(hi - (((event.clientY - box.top) / box.height) * 132 - 8) / 116 * (hi - lo)).toFixed(3)
  drag.value = { ...active, values: next }
}
function finish(event: PointerEvent) {
  if (!drag.value || event.pointerId !== drag.value.pointer) return
  const values = drag.value.values
  drag.value = undefined
  if (!fixed && values !== handles.value) emit('change', bezier(values))
}
function setCoordinate(index: number, input: HTMLInputElement) {
  const value = input.valueAsNumber
  if (!input.validity.valid || !Number.isFinite(value)) {
    input.value = String(handles.value![index])
    return
  }
  // Replace only this coordinate, using any earlier tab-through edits.
  emit('change', source => {
    const next = controls(source)
    if (!next) return source
    next[index] = value
    return bezier(next)
  })
}
watch([() => fixed, () => ease], () => { drag.value = undefined })
</script>

<template>
  <div class="segment">
    <div class="tools">
      <strong>{{ t('Curva del tramo') }}</strong>
      <button v-if="!points" :disabled="fixed" @click="emit('change', 'cubic-bezier(0.25, 0.1, 0.25, 1)')">Bézier</button>
      <button v-if="overridden" :disabled="fixed" @click="emit('change', undefined)">{{ t('Usar curva del movimiento') }}</button>
    </div>
    <svg viewBox="0 0 240 132" preserveAspectRatio="none" :aria-label="ease">
      <rect :x="x(0)" :y="y(1)" width="216" :height="y(0) - y(1)" />
      <polyline :points="line" />
      <circle v-if="progress >= 0 && progress <= 1" class="sample" :cx="x(progress)" :cy="y(curve(progress))" r="4" />
      <template v-if="points">
        <g v-for="i in [0, 2]" :key="i">
          <line :x1="x(i / 2)" :y1="y(i / 2)" :x2="x(points[i]!)" :y2="y(points[i + 1]!)" />
          <circle class="handle" :cx="x(points[i]!)" :cy="y(points[i + 1]!)" r="5"
            @pointerdown="begin($event, i)" @pointermove="move" @pointerup="finish" @lostpointercapture="drag = undefined" />
        </g>
      </template>
    </svg>
    <div v-if="points" class="coordinates">
      <label v-for="(name, i) in names" :key="name">{{ name }}
        <input type="number" :disabled="fixed" step="any" :min="i % 2 ? undefined : 0" :max="i % 2 ? undefined : 1"
          :value="points[i]" @change="setCoordinate(i, $event.target as HTMLInputElement)" @keydown.enter="($event.target as HTMLInputElement).blur()">
      </label>
    </div>
  </div>
</template>

<style scoped>
.segment { display: grid; gap: 7px }
.tools { display: flex; justify-content: space-between; align-items: center; gap: 4px; font-size: 12px }
.tools button { min-height: 24px; padding: 0 6px }
svg { width: 100%; height: 132px; background: var(--ground); border-radius: 6px }
rect { fill: var(--panel); stroke: var(--line-strong); stroke-width: 1px; stroke-dasharray: 3 4 }
polyline { fill: none; stroke: var(--accent); stroke-width: 2 }
line { stroke: var(--muted); stroke-width: 1 }
circle { fill: var(--text) }
.handle { cursor: grab; stroke: var(--accent); stroke-width: 2; touch-action: none }
.handle:active { cursor: grabbing }
.coordinates { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px }
.coordinates label { font-size: 11px; color: var(--muted) }
.coordinates input[type=number] { display: block; width: 100%; padding: 0 4px; color: var(--text); font-size: 12px }
</style>

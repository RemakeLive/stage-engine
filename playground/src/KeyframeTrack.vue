<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Layer, Motion, MotionStop, MotionValue } from '../../src/index.ts'
import { t } from './i18n.ts'
import type { Studio } from './studio.ts'

const { studio, layer, motion, origin, length, end } = defineProps<{
  studio: Studio; layer: Layer; motion: Motion; origin: number; length: number; end: number
}>()
const { selection, keyframe, run } = studio
const fixed = computed(() => studio.locked.has(`${selection.scene}/${layer.id}`))
const drag = ref<{ property: string; index: number; pointer: number; x: number; width: number; offset: number }>()
const offsetOf = (stops: (MotionStop | MotionValue)[], i: number) => {
  const stop = stops[i]!
  return (typeof stop === 'object' ? stop.offset : undefined) ?? i / (stops.length - 1)
}
const percent = (time: number) => `${100 * time / length}%`
const lanes = computed(() => Object.entries(motion.properties).map(([property, stops]) => ({
  property,
  frames: stops.map((stop, index) => {
    const offset = offsetOf(stops, index)
    const active = drag.value?.property === property && drag.value.index === index
    const time = origin + (active ? drag.value!.offset : offset) * motion.duration
    const movable = !fixed.value && index > 0 && index < stops.length - 1
    const value = typeof stop === 'object' ? stop.value : stop
    const label = t('Fotograma {index} de {property} · {value} · {ms} ms', { index: index + 1, property, value, ms: Math.round(time) })
    return { index, time, active, movable, offset, label }
  }).filter(frame => frame.time >= (layer.start ?? 0) && frame.time <= end),
})))

function begin(event: PointerEvent, property: string, index: number, offset: number) {
  if (!event.isPrimary || event.button || drag.value) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  drag.value = { pointer: event.pointerId, x: event.clientX, width: target.parentElement!.clientWidth, property, index, offset }
}

function limit(property: string, index: number, requested: number) {
  const stops = motion.properties[property]!
  // Stay inside the neighbouring stops and the visible portion of the layer.
  const min = Math.max(offsetOf(stops, index - 1), ((layer.start ?? 0) - origin) / motion.duration)
  const max = Math.min(offsetOf(stops, index + 1), (end - origin) / motion.duration)
  return Math.min(max, Math.max(min, Math.round(requested * 1000) / 1000))
}

function move(event: PointerEvent) {
  const edit = drag.value
  if (!edit || edit.pointer !== event.pointerId || !edit.width) return
  const offset = offsetOf(motion.properties[edit.property]!, edit.index)
  const dx = event.clientX - edit.x
  edit.offset = Math.abs(dx) < 3 ? offset : limit(edit.property, edit.index, offset + dx * length / edit.width / motion.duration)
}

function visit(property: string, index: number, offset: number) {
  const stops = motion.properties[property]!
  const place = { scene: selection.scene, layer: layer.id, index: selection.motion }
  keyframe.value = { property, index }
  if (studio.state.value?.playing) run('pause')
  if (!fixed.value && offset !== offsetOf(stops, index)) {
    const values = stops.slice()
    const old = stops[index]!
    values[index] = typeof old === 'object' ? { ...old, offset } : { value: old, offset }
    run('update_motion', { ...place, changes: { properties: { ...motion.properties, [property]: values } } })
  }
  // A layer cut ends just before its end time. A repeating motion starts
  // its next cycle at exactly duration, so preview the preceding instant.
  const time = origin + offset * motion.duration
  const cut = (time === layer.end && time < length) || (offset === 1 && (motion.repeat ?? 1) !== 1)
  run('seek', { scene: place.scene, time: Math.max(layer.start ?? 0, time - (cut ? 1 : 0)) })
}

function finish(event: PointerEvent) {
  const edit = drag.value
  if (!edit || edit.pointer !== event.pointerId) return
  move(event)
  drag.value = undefined
  visit(edit.property, edit.index, edit.offset)
}
</script>

<template>
  <div v-for="{ property, frames } in lanes" :key="property" class="lane">
    <i :style="{ left: percent(Math.max(0, origin)), width: percent(Math.max(0, Math.min(end, origin + motion.duration) - Math.max(0, origin))) }" />
    <button v-for="frame in frames" :key="frame.index" class="diamond" :class="{ movable: frame.movable, active: frame.active }"
      :style="{ left: percent(frame.time) }" :aria-pressed="keyframe?.property === property && keyframe.index === frame.index"
      :title="frame.label" :aria-label="frame.label"
      @click="(!frame.movable || !$event.detail) && visit(property, frame.index, frame.offset)"
      @pointerdown="frame.movable && begin($event, property, frame.index, frame.offset)"
      @pointermove="move" @pointerup="finish" @lostpointercapture="drag = undefined" @pointercancel="drag = undefined"
      @keydown.left.prevent="frame.movable && visit(property, frame.index, limit(property, frame.index, frame.offset - .01))"
      @keydown.right.prevent="frame.movable && visit(property, frame.index, limit(property, frame.index, frame.offset + .01))">
      <span v-if="frame.active">{{ Math.round(frame.time) }} ms</span>
    </button>
  </div>
</template>

<style scoped>
.lane { position: relative; height: var(--lane); background: color-mix(in srgb, var(--label) 5%, transparent) }
.lane > i { position: absolute; top: 50%; height: 1px; background: var(--label) }
.diamond {
  position: absolute; transform: translateX(-50%); width: 16px; height: 100%; min-height: 0;
  padding: 0; background: none; touch-action: none; scroll-margin-top: 27px;
}
.diamond:hover:enabled { background: transparent }
.diamond.movable { cursor: ew-resize }
.diamond::before {
  content: ''; width: 7px; height: 7px; transform: rotate(45deg); background: var(--panel);
  box-shadow: 0 0 0 1.5px var(--label), 0 0 0 5px color-mix(in srgb, var(--label) 14%, var(--panel));
}
.diamond[aria-pressed=true]::before { background: var(--label) }
.diamond:is(:hover, :focus-visible, .active)::before { background: var(--text) }
.diamond:is(:hover, :focus-visible, .active) { z-index: 3 }
.diamond span {
  position: absolute; bottom: 100%; padding: 2px 6px; border-radius: 4px;
  color: var(--panel); background: var(--text); font-variant-numeric: tabular-nums;
}
</style>

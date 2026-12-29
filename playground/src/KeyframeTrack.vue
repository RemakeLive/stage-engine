<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { t } from './i18n.ts'
import { useKeyframes } from './keyframes.ts'
import type { Point } from './keyframe-sampling.ts'
import type { Studio } from './studio.ts'

const { studio, length, top, interval } = defineProps<{ studio: Studio; length: number; top: number; interval: number }>()
const { keyframe } = studio
const { lanes, motion, fixed, visit, time, offset, now, insert, patch, duplicate, remove } = useKeyframes(studio)
const root = ref<HTMLElement>()
const percent = (ms: number) => 100 * Math.min(1, Math.max(0, ms / length)) + '%'
const label = (key: string, i: number, point: Point) =>
  t('Fotograma {index} de {name} · {time} ms · {value}', { index: i + 1, name: key, time: Math.round(time(point.offset)), value: point.value })
type Lane = { key: string; points: Point[] }
type Gesture = { key: string; index: number; ms: number; x: number; scale: number; pointer: number; id: HTMLElement }
const drag = ref<Gesture>()
function cancel() {
  const active = drag.value
  drag.value = undefined
  if (active?.id.hasPointerCapture(active.pointer)) active.id.releasePointerCapture(active.pointer)
}
watch([motion, fixed], cancel, { flush: 'sync' })
onBeforeUnmount(cancel)

function begin(event: PointerEvent, lane: Lane, index: number) {
  if (!event.isPrimary || event.button || drag.value) return
  const id = event.currentTarget as HTMLElement
  id.setPointerCapture(event.pointerId)
  drag.value = { id, key: lane.key, index, x: event.clientX, pointer: event.pointerId,
    ms: time(lane.points[index]!.offset), scale: length / root.value!.clientWidth }
}

function move(event: PointerEvent, lane: Lane) {
  const active = drag.value
  if (!active || event.pointerId !== active.pointer || fixed.value) return
  const { scale, index, x } = active
  const from = time(lane.points[index]!.offset)
  if (Math.abs(event.clientX - x) < 3) { active.ms = from; return }
  let ms = Math.round(from + (event.clientX - x) * scale)
  // Shift quantizes to a 60 fps grid. Alt bypasses the nearby guides.
  if (event.shiftKey) ms = Math.round(ms * .06) / .06
  else if (!event.altKey) {
    let nearest = 6 * scale
    const snap = (guide: number) => {
      const distance = Math.abs(guide - ms)
      if (distance < nearest) { nearest = distance; snapped = guide }
    }
    let snapped = ms
    if (now.value != null) snap(now.value)
    snap(Math.round(ms / interval) * interval)
    for (const other of lanes.value) if (other.key !== lane.key) {
      for (const point of other.points) snap(time(point.offset))
    }
    ms = snapped
  }
  // Keep consecutive stops distinct even when a drag crosses its neighbour.
  const low = index > 0 ? Math.min(from, time(lane.points[index - 1]!.offset) + 1) : time(0)
  const high = index + 1 < lane.points.length ? Math.max(from, time(lane.points[index + 1]!.offset) - 1) : time(1)
  active.ms = Math.min(length, high, Math.max(0, low, ms))
}

function finish(event: PointerEvent, lane: Lane) {
  const active = drag.value
  if (!active || event.pointerId !== active.pointer) return
  move(event, lane)
  const { key, index, ms } = active
  cancel()
  const from = lane.points[index]!.offset
  if (fixed.value || ms === time(from)) visit(key, index, from)
  else patch(key, index, { offset: offset(ms) })
}

function add(event: MouseEvent, key: string) {
  const rect = root.value!.getBoundingClientRect()
  const ms = Math.round((event.clientX - rect.left) * length / rect.width)
  if (ms >= time(0) && ms <= time(1)) insert(key, ms)
}

async function keyboard(event: KeyboardEvent, lane: Lane, i?: number) {
  const { key, points } = lane
  const copy = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd'
  const erase = ['Delete', 'Backspace'].includes(event.key)
  const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
  if (!direction && !copy && !erase && !['Insert', 'Escape'].includes(event.key)) return
  event.stopPropagation()
  event.preventDefault()
  if (event.key === 'Escape') return cancel()
  if (fixed.value || drag.value) return
  if (event.key === 'Insert') await insert(key)
  else if (i === undefined) return
  else if (copy) await duplicate(key, i)
  else if (erase) await remove(key, i)
  else {
    const ms = time(points[i]!.offset) + direction * (event.shiftKey ? 10 : 1)
    await patch(key, i, { offset: offset(ms) })
  }
  await nextTick()
  root.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
}
</script>

<template>
  <div ref="root" class="keyframes" :style="{ top: top + 'px' }">
    <div v-for="lane in lanes" :key="lane.key" class="lane">
      <button class="add-point" :aria-label="t('Añadir fotograma a {name}', { name: lane.key })" :disabled="fixed"
        :title="t('Clic para insertar · Insert para añadir en el cabezal')"
        :style="{ left: percent(time(0)), width: percent(Math.min(length, time(1)) - Math.max(0, time(0))) }"
        @keydown="keyboard($event, lane)" @click="$event.detail ? add($event, lane.key) : insert(lane.key)" />
      <template v-for="(point, i) in lane.points" :key="i">
        <button v-if="time(point.offset) >= 0 && time(point.offset) <= length" class="diamond"
          :class="{ moving: drag?.key === lane.key && drag.index === i }"
          :aria-pressed="keyframe?.key === lane.key && keyframe.index === i"
          :style="{ left: percent(drag?.key === lane.key && drag.index === i ? drag.ms : time(point.offset)) }"
          :aria-label="label(lane.key, i, point)" :title="label(lane.key, i, point) + ' · ' + t('Mayús ajusta a 60 fps · Alt omite las guías · Flechas mueven 1 ms')"
          @pointerdown="begin($event, lane, i)" @pointermove="move($event, lane)" @pointerup="finish($event, lane)"
          @lostpointercapture="cancel" @pointercancel="cancel" @keydown="keyboard($event, lane, i)"
          @click="!$event.detail && visit(lane.key, i, point.offset)">
          <span v-if="drag?.key === lane.key && drag.index === i">{{ Math.round(drag.ms) }} ms</span>
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.keyframes { position: absolute; inset-inline: 0 }
.lane { height: 26px; position: relative; background: color-mix(in srgb, var(--label) 5%, transparent) }
.lane button, .lane button:hover:enabled { position: absolute; min-height: 0; padding: 0; height: 100%; background: transparent; scroll-margin-top: 30px }
.add-point { cursor: copy }
.add-point::after { content: ''; width: 100%; height: 1px; background: var(--label) }
.add-point:hover:enabled::after { height: 2px }
.diamond { width: 16px; transform: translateX(-50%); touch-action: pan-y; cursor: ew-resize }
.diamond::before { content: ''; width: 8px; height: 8px; transform: rotate(45deg); background: var(--panel); box-shadow: 0 0 0 1.5px var(--label), 0 0 0 3px var(--ground) }
.diamond[aria-pressed=true]::before { background: var(--label) }
.diamond:is(:hover, :focus-visible, .moving)::before { background: var(--text) }
.diamond:is(:hover, :focus-visible, .moving) { z-index: 3 }
.diamond span { position: absolute; bottom: 100%; padding: 2px 6px; border-radius: 4px; color: var(--panel); background: var(--text); font-variant-numeric: tabular-nums }
</style>

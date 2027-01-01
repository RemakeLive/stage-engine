<script setup lang="ts">
import { t, formatNumber } from './i18n.ts'
import { arrangeRows } from './timeline-rows.ts'
import { ChevronRight, Maximize2, ZoomIn } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { markerTimes, motionDelay, offsetOf, timedMotions, exitLength, motionLength, type Layer, type Motion } from '../../src/index.ts'
import KeyframeTrack from './KeyframeTrack.vue'
import { useKeyframes } from './keyframes.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio, nativeTrack, nativeEnd } = defineProps<{ studio: Studio; nativeEnd?: number; nativeTrack?: { name: string; times: number[]; current: number | undefined } }>()
const { document, selection, run, state, locked, loading, projectRevision } = studio
const tracks = ref<HTMLElement>()
watch([tracks, () => selection.scene, () => selection.layer, () => selection.motion], () => {
  const row = tracks.value?.querySelector('.track.chosen')
  const target = row?.querySelector('.motion.selected') ?? row?.querySelector('.clip')
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })
type Edge = 'move' | 'start' | 'end'
const drag = shallowRef<{ source: Layer; preview: Layer; changes: object }>()
let cancelGesture: (() => void) | undefined
watch([document, loading, projectRevision, () => selection.scene], () => cancelGesture?.(), { flush: 'sync' })
onBeforeUnmount(() => cancelGesture?.())

const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const length = computed(() => {
  if (!scene.value) return 0
  if (scene.value.duration) return scene.value.duration
  const ends = scene.value.layers.map(layer => (layer.end ?? (layer.start ?? 0) + Math.max(0, ...timedMotions(layer).map(motion => (motionLength(motion.repeat === 'infinite' ? { ...motion, repeat: 1 } : motion))))))
  const paused = nativeEnd !== undefined && !state.value?.playing
    ? state.value?.active.findLast(item => item.scene === selection.scene)?.time : undefined
  return Math.max(Math.ceil(paused ?? 0), Math.max(3000, nativeEnd ?? 0, ...ends) + 500)
})
const now = computed(() => {
  const active = state.value?.active.findLast(item => item.scene === scene.value?.id)
  return active ? Math.min(active.time, length.value) : null
})
const layers = computed(() => (scene.value?.layers ?? []).map(layer =>
  drag.value?.source === layer ? drag.value.preview : layer
).reverse())
const viewport = ref<HTMLElement>()
const zoom = ref(1)
async function magnify(factor: number, pointer?: number) {
  const area = viewport.value, element = tracks.value
  if (!area || !element || !element.clientWidth) return
  const left = element.getBoundingClientRect().left
  const x = pointer ?? left + area.scrollLeft + element.clientWidth / (zoom.value * 2)
  const fraction = (x - left) / element.clientWidth
  const scroll = area.scrollLeft
  const old = element.clientWidth
  zoom.value = Math.min(12, Math.max(1, zoom.value * factor))
  await nextTick()
  area.scrollLeft = zoom.value === 1 ? 0 : scroll + fraction * (element.clientWidth - old)
}
function wheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  void magnify(event.deltaY < 0 ? 1.25 : .8, event.clientX)
}
watch([projectRevision, () => selection.scene], () => { zoom.value = 1 })
const width = ref(0)
watch(tracks, (element, _, cleanup) => {
  if (!element) return
  const observer = new ResizeObserver(([entry]) => { width.value = entry!.contentRect.width })
  observer.observe(element)
  cleanup(() => observer.disconnect())
})
// Keep labels legible on narrow screens and bound the tick count for long scenes.
const interval = computed(() => {
  const count = Math.min(10, Math.max(1, width.value / 56))
  const minimum = length.value / count
  return [100, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000].find(step => step >= minimum)
    ?? Math.ceil(minimum / 60000) * 60000
})
const percent = (time: number) => `${(time / length.value) * 100}%`
const marks = computed(() => {
  const spacing = width.value * interval.value / length.value
  const count = Math.floor(length.value / interval.value) + 1
  return Array.from({ length: count }, (_, index) => {
    const time = index * interval.value
    const label = `${time / 1000}s`
    const trailing = index > 0 && width.value - index * spacing < label.length * 7 + 6
    return { left: percent(time), trailing, label: trailing && spacing < 84 ? '' : label }
  })
})

const bounds = (layer: Layer) => ({
  start: layer.start ?? 0,
  end: Math.min(layer.end ?? length.value, length.value),
})

function motionBounds(layer: Layer, motion: Motion) {
  const { start, end } = bounds(layer)
  const delay = motionDelay(motion, markerTimes(layer.markers))
  const span = motion.repeat === 'infinite' ? end - start - delay : motionLength(motion) - (motion.delay ?? 0)
  const from = (motion.at === 'end' ? end - exitLength(layer) : start) + delay
  return { left: percent(from), width: percent(Math.max(20, span)) }
}

function clipChanges(layer: Layer, edge: Edge, delta: number) {
  const { start, end } = bounds(layer)
  if (edge === 'end') {
    const next = Math.max(start + 50, end + delta)
    return next === end ? undefined : { end: next }
  }
  if (edge === 'start') {
    const next = Math.max(0, Math.min(start + delta, end - 50))
    return next === start ? undefined : { start: next }
  }
  // Both endpoints must travel the same distance, even at the origin.
  const distance = Math.max(-start, delta)
  if (distance) return { start: start + distance, ...(layer.end !== undefined && { end: layer.end + distance }) }
}

function motionChanges(layer: Layer, motion: Motion, edge: Edge, delta: number) {
  if (edge === 'move') {
    const previous = motion.delay ?? 0
    if (motion.at === 'end') {
      // Exit motions share an anchor set by the longest one. Keep it fixed
      // so moving this bar does not shift the rest of the layer's exits.
      const siblings = layer.motions!.filter(item => item !== motion && item.at === 'end')
      const room = Math.max(0, ...siblings.map(motionLength)) - motionLength(motion)
      if (room < 0) return
      delta = Math.min(delta, room)
    }
    const delay = Math.max(0, previous + delta)
    if (delay !== previous) return { delay }
    return
  }
  // The handle controls the whole bar. Spread is fixed and duration is per iteration.
  if (motion.repeat === 'infinite') return
  const duration = Math.max(50, motion.duration + delta / (motion.repeat ?? 1))
  if (duration !== motion.duration) return { duration }
}

// Keep a single patch for both the live preview and the eventual command.
function preview(layer: Layer, motion: number | null, edge: Edge, delta: number) {
  if (!delta) return
  if (motion === null) {
    const changes = clipChanges(layer, edge, delta)
    if (changes) return { source: layer, preview: { ...layer, ...changes }, changes }
    return
  }
  const motions = [...layer.motions!]
  const row = motions[motion]!
  const changes = motionChanges(layer, row, edge, delta)
  if (!changes) return
  motions[motion] = { ...row, ...changes }
  return { source: layer, preview: { ...layer, motions }, changes }
}

function grab(event: PointerEvent, layer: Layer, motion: number | null, edge: Edge) {
  if (event.button || !event.isPrimary || cancelGesture || loading.value) return
  const place = { scene: selection.scene, layer: layer.id }
  const { clientX: origin, pointerId } = event
  const lockKey = `${place.scene}/${place.layer}`
  const source = document.value
  const project = projectRevision.value
  const scale = length.value / tracks.value!.clientWidth
  const target = event.currentTarget as HTMLElement
  const valid = () => cancelGesture === cancel && !loading.value && document.value === source &&
    projectRevision.value === project && selection.scene === place.scene

  function move({ clientX, pointerId: pointer }: PointerEvent) {
    if (pointer !== pointerId || locked.has(lockKey) || (!drag.value && Math.abs(clientX - origin) <= 3)) return
    drag.value = preview(layer, motion, edge, Math.round(((clientX - origin) * scale) / 50) * 50)
  }
  function release() {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', finish)
    target.removeEventListener('pointercancel', interrupt)
    target.removeEventListener('lostpointercapture', interrupt)
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId)
  }
  function cancel() {
    release()
    cancelGesture = undefined
    drag.value = undefined
  }
  function interrupt(event: PointerEvent) {
    if (event.pointerId === pointerId) cancel()
  }
  async function finish(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    move(event)
    release()
    if (!valid() || !target.isConnected) return cancel()
    // Expanding a motion row on pointerdown would move the clip during the drag.
    const selected = selection.layer === layer.id && selection.motion === motion
    const selecting = selected ? undefined : run('select', { ...place, ...(motion !== null && { motion }) }, valid)
    const changes = drag.value?.changes
    if (changes && !locked.has(lockKey)) {
      const editable = () => valid() && !locked.has(lockKey)
      if (motion !== null) await run('update_motion', { ...place, index: motion, changes }, editable)
      else await run('update_layer', { ...place, changes }, editable)
    } else await selecting
    if (cancelGesture === cancel) cancel()
  }

  target.setPointerCapture(pointerId)
  cancelGesture = cancel
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', finish)
  target.addEventListener('pointercancel', interrupt)
  target.addEventListener('lostpointercapture', interrupt)
}

// A closed scene reads as zero. Native range controls emit no input
// when the user chooses that same position again.
function openAtStart(event: Event) {
  if (scene.value && now.value === null && (event.target as HTMLInputElement).valueAsNumber === 0) {
    run('seek', { scene: scene.value.id, time: 0 })
  }
}

const { lanes, layer: selectedLayer, markers, member, baseTime, motion: selectedMotion } = useKeyframes(studio)
const guides = computed(() => [...markers.value].map(([id, ms]) => ({ id, at: ms + (selectedLayer.value?.start ?? 0) })).filter(m => m.at <= length.value))
const offsets = computed(() => {
  const m = selectedMotion.value
  const base = baseTime.value
  if (!m?.elements || !m.spread || base === undefined) return []
  // Render at most 64 representative ticks, including both endpoints.
  const n = Math.min(m.elements, 64)
  const count = m.elements
  const indices = Array.from({ length: n }, (_, i) => n === 1 ? 0 : Math.round(i * (count - 1) / (n - 1)))
  if (!indices.includes(member.value)) indices[Math.max(1, Math.min(n - 2, Math.round(member.value * (n - 1) / (count - 1))))] = member.value
  return indices.map(index => ({ index, at: base + offsetOf(m, index, count) }))
    .filter(item => item.at >= 0 && item.at <= length.value)
})
const folded = ref(new Set<string>())
const motions = computed(() => selectedLayer.value?.motions ?? [])
const rows = computed(() => arrangeRows(motions.value, folded.value, selection.motion, lanes.value.length))
const motionTop = (index: number) => rows.value.tops.get(index) ?? 0
const rowHeight = (layer: Layer) => selection.layer === layer.id ? rows.value.height + (nativeTrack ? 26 : 0) : 36
function seekKey(time: number) {
  const revision = projectRevision.value
  void run('pause', {}, revision)
  void run('seek', { scene: selection.scene, time }, revision)
}
const part = computed(() => studio.objects.current)
const groupOf = (target: string) => motions.value.find(m => m.channel && (m.target === target || m.members?.includes(target)))?.target
const activeTarget = computed(() => part.value && groupOf(part.value.id))
function groupName(target: string) {
  return activeTarget.value === target ? part.value!.name : studio.objects.items.find(item => item.id === target)?.name ?? target
}
function toggle(target: string) {
  if (!folded.value.delete(target)) folded.value.add(target)
}
watch([projectRevision, () => selection.scene, () => selection.layer], () => folded.value.clear())
watch(selectedMotion, m => {
  if (m?.channel && m.target) folded.value.delete(m.target)
})
watch(() => part.value?.id, async id => {
  if (!id || selection.motion !== null) return
  const target = groupOf(id)
  if (!target) return
  folded.value.delete(target)
  await nextTick()
  viewport.value?.querySelector('.group-name.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
})
const targetOf = (motion: Motion) => motion.name ?? motion.channel ?? motion.target ?? t('capa')
</script>

<template>
  <section v-if="scene" class="timeline" ref="viewport" :style="{ '--zoom': zoom }" :aria-label="t('Línea de tiempo')">
    <div class="names">
      <div class="ruler">{{ now === null ? t('Cerrada') : `${formatNumber(now / 1000, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s` }}
        <button :aria-label="t('Ampliar línea de tiempo')" :title="t('Ampliar línea de tiempo')" :disabled="zoom >= 12" @click="magnify(1.5)"><ZoomIn /></button>
        <button :aria-label="t('Ajustar línea de tiempo')" :title="t('Ajustar línea de tiempo')" :disabled="zoom === 1" @click="magnify(0)"><Maximize2 /></button>
      </div>
      <div v-for="layer in layers" :key="layer.id" class="layer-name"
        :class="{ active: selection.layer === layer.id }" :style="{ height: rowHeight(layer) + 'px', '--label': labelOf(scene, layer.id) }">
        <button class="layer-select" :aria-pressed="selection.layer === layer.id" @click="run('select', { scene: scene.id, layer: layer.id })"><i class="label" /><span :title="layer.name ?? layer.id">{{ layer.name ?? layer.id }}</span></button>
        <template v-if="selection.layer === layer.id">
          <button v-for="group in rows.groups" :key="group.target" class="group-name"
            :class="{ current: activeTarget === group.target }" :data-target="group.target"
            :style="{ top: group.top + 1 + 'px' }" :aria-expanded="!folded.has(group.target)"
            :title="groupName(group.target)" @click="toggle(group.target)">
            <ChevronRight /><span>{{ groupName(group.target) }}</span><small>{{ group.indices.length }}</small>
          </button>
          <template v-for="(m, i) in layer.motions" :key="i">
            <button v-if="rows.tops.has(i)" class="target-name" :data-motion-index="i" :class="{ nested: m.channel && m.target }"
              :style="{ top: motionTop(i) + 1 + 'px' }" :title="targetOf(m)" :aria-pressed="selection.motion === i"
              @click="run('select', { scene: scene.id, layer: layer.id, motion: i })">
              <span>{{ targetOf(m) }}</span>
            </button>
          </template>
          <span v-if="nativeTrack" class="native-name">{{ nativeTrack.name }}</span>
          <div v-if="rows.laneTop" class="lane-labels" :style="{ top: rows.laneTop + 1 + 'px' }">
            <code v-for="lane in lanes" :key="lane.key" :title="lane.key">{{ lane.key }}</code>
          </div>
        </template>
      </div>
    </div>
    <div ref="tracks" class="tracks" @wheel="wheel" :style="{ '--interval': percent(interval) }">
      <div class="ruler seekable">
        <span v-for="mark in marks" :key="mark.left" :style="{ left: mark.left }" :class="{ trailing: mark.trailing }" aria-hidden="true">{{ mark.label }}</span>
        <input type="range" min="0" :max="length" :value="now ?? 0"
          :aria-label="t('Mover el cabezal')" :aria-valuetext="now === null ? t('Cerrada') : `${formatNumber(now / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} s`"
          @keydown.home="openAtStart" @click="openAtStart"
          @input="run('seek', { scene: scene.id, time: ($event.target as HTMLInputElement).valueAsNumber })">
      </div>
      <div v-for="layer in layers" :key="layer.id" class="track" :class="{ chosen: selection.layer === layer.id }" :style="{ height: `${rowHeight(layer)}px`, '--label': labelOf(scene, layer.id) }">
        <div class="clip" :class="{ hidden: layer.hidden }" :data-bar="layer.id" :style="{ left: percent(bounds(layer).start), width: percent(bounds(layer).end - bounds(layer).start) }" @pointerdown="grab($event, layer, null, 'move')">
          <span :title="layer.name ?? layer.id">{{ layer.name ?? layer.id }}<b v-if="selection.layer === layer.id && studio.objects.current"> › {{ studio.objects.current.name }}</b></span>
          <i class="edge" @pointerdown.stop="grab($event, layer, null, 'start')" /><i class="edge end" @pointerdown.stop="grab($event, layer, null, 'end')" />
        </div>
        <template v-if="selection.layer === layer.id">
          <div v-for="group in rows.groups" :key="group.target" class="group-band" :style="{ top: group.top + 'px' }">
            <i v-for="i in group.indices" :key="i" :style="motionBounds(layer, layer.motions![i]!)" />
          </div>
        </template>
        <div v-for="(motion, i) in layer.motions" :key="i" v-show="selection.layer !== layer.id || rows.tops.has(i)" class="motion" :data-channel="motion.channel" :class="{ selected: selection.layer === layer.id && selection.motion === i, exit: motion.at === 'end', step: typeof motion.at === 'number' }" :style="{ ...(selection.layer === layer.id && { top: `${motionTop(i)}px` }), ...motionBounds(layer, motion) }" :title="`${targetOf(motion)}: ${Object.keys(motion.properties).join(', ')}`"
          :role="selection.layer === layer.id ? 'button' : undefined" :tabindex="selection.layer === layer.id ? 0 : undefined"
          @keydown.enter.prevent="run('select', { scene: scene.id, layer: layer.id, motion: i })"
          @keydown.space.stop.prevent="run('select', { scene: scene.id, layer: layer.id, motion: i })"
          @pointerdown="grab($event, layer, i, 'move')">
          <template v-if="selection.layer === layer.id"><span>{{ typeof motion.at === 'number' ? `${motion.at} · ` : '' }}{{ targetOf(motion) }} <small>{{ Object.keys(motion.properties).join(', ') }}</small></span><i v-if="motion.repeat !== 'infinite'" class="edge end" @pointerdown.stop="grab($event, layer, i, 'end')" /></template>
        </div>
        <template v-if="selection.layer === layer.id && selection.motion !== null && rows.tops.has(selection.motion)">
          <i v-for="tick in offsets" :key="tick.index" class="stagger-tick" :class="{ current: tick.index === member }"
            :style="{ top: motionTop(selection.motion) + 18 + 'px', left: percent(tick.at) }"
            :title="t('Elemento {index} · {time} ms', { index: tick.index + 1, time: +tick.at.toFixed(2) })" />
        </template>
        <div v-if="selection.layer === layer.id && nativeTrack" class="native-keys">
          <button v-for="at in nativeTrack.times.filter(at => at <= bounds(layer).end)" :key="at" :style="{ left: percent(at) }"
            :aria-label="nativeTrack.name + ' · ' + at + ' ms'" :title="nativeTrack.name + ' · ' + at + ' ms'"
            :aria-pressed="nativeTrack.current === at" @click="seekKey(at)" />
        </div>
        <KeyframeTrack v-if="selection.layer === layer.id && rows.laneTop && lanes.length" :studio="studio" :length="length" :top="rows.laneTop" :interval="interval" />
      </div>
      <div v-for="guide in guides" :key="guide.id" class="marker-guide" :style="{ left: percent(guide.at) }"><span>{{ guide.id }}</span></div>
      <div v-if="now !== null" class="head" :style="{ left: percent(now) }" />
    </div>
  </section>
  <p v-else class="hint">{{ t('Selecciona una escena para ver sus tiempos.') }}</p>
</template>

<style scoped>
.timeline {
  flex: 1;
  min-height: 0;
  display: grid;
  --label-width: var(--rail, 158px);
  grid-template-columns: var(--label-width) max(0px, calc((100% - var(--label-width)) * var(--zoom)));
  overflow: auto;
  user-select: none;
  background: var(--ground);
}
.ruler {
  position: sticky;
  top: 0;
  z-index: 4;
  height: 30px;
  background: var(--panel);
  color: var(--muted);
  font: 11px/30px 'JetBrains Mono Variable', monospace;
}
.names { position: sticky; left: 0; z-index: 6; background: var(--panel); border-right: 1px solid var(--line) }
.layer-name { position: relative }
.native-name, .native-keys { position: absolute; bottom: 0; inset-inline: 0; height: 26px; line-height: 26px }
.native-name { padding-inline: 24px 4px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--muted) }
.native-keys { background: linear-gradient(var(--line-strong), var(--line-strong)) center / 100% 1px no-repeat }
.native-keys button { position: absolute; width: 18px; min-height: 24px; translate: -50% 0; background: none; padding: 0 }
.native-keys button::before { content: ''; width: 9px; height: 9px; rotate: 45deg; border: 2px solid var(--label); background: var(--ground) }
.native-keys button[aria-pressed=true]::before { background: var(--label) }
.layer-name.active { background: var(--raised) }
.lane-labels { position: absolute; inset-inline: 36px 8px; pointer-events: none }
.lane-labels code { display: block; line-height: 26px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--muted) }
.stagger-tick.current { z-index: 4; width: 3px; height: 10px; transform: translateY(-5px); background: var(--text) }
.stagger-tick { position: absolute; width: 2px; height: 5px; z-index: 3; background: var(--label); pointer-events: none }
.marker-guide { position: absolute; pointer-events: none; top: 30px; bottom: 0; border-left: 1px dashed var(--accent); z-index: 3 }
.marker-guide span { position: absolute; top: -1px; left: 0; color: var(--accent-text); background: var(--panel); font-size: 10px; padding-inline: 4px; max-width: 80px; overflow: hidden; text-overflow: ellipsis }
.names .ruler { display: flex; align-items: center; padding-left: 6px; color: var(--accent-text); font-size: 11px; white-space: nowrap }
.names .ruler button { width: 22px; height: 24px; flex: none; padding: 4px; border: none; align-items: center }
.names .ruler button:first-of-type { margin-left: auto }
.names .ruler button svg { width: 14px }
.names button {
  display: flex;
  align-items: start;
  justify-content: start;
  gap: 9px;
  width: 100%;
  min-height: 0;
  padding: 9px 14px;
  border-radius: 0;
  border-top: 1px solid var(--line);
  background: none;
  line-height: 17px;
  scroll-margin-top: 30px;
}
.names .label { margin-top: 4px }
.names .layer-select { height: 36px }
.names .group-name, .names .target-name {
  position: absolute; inset-inline: 0; align-items: center; gap: 5px; padding: 0 8px;
  height: 24px; border: 0; color: var(--muted); font-size: 11px; white-space: nowrap;
}
.names .group-name { color: var(--text); font-weight: 600 }
.names .group-name svg { width: 13px; height: 13px; flex: none }
.names .group-name[aria-expanded=true] svg { transform: rotate(90deg) }
.names .group-name small { margin-left: auto }
.names .group-name.current { color: var(--accent-text) }
.names .target-name.nested { padding-left: 26px }
.names .target-name[aria-pressed=true] { color: var(--text); background: var(--hover) }
.names .target-name:hover, .names .group-name:hover { background: var(--hover) }
.group-band { position: absolute; inset-inline: 0; height: 24px; background: var(--panel); pointer-events: none; overflow: hidden }
.group-band i { position: absolute; top: 10px; height: 4px; border-radius: 2px; background: var(--label); opacity: .65 }
.names button span { overflow: hidden; text-overflow: ellipsis }
.names button[aria-pressed=true] { background: var(--raised); font-weight: 650 }
.names button:focus-visible { outline-offset: -2px }
.tracks {
  position: relative;
  margin-inline: 14px 16px;
  background: linear-gradient(to right, var(--line) 1px, transparent 1px) left top / var(--interval) 100%;
}
.seekable { background: linear-gradient(to right, var(--line-strong) 1px, transparent 1px) left bottom / calc(var(--interval) / 5) 5px repeat-x, var(--ground) }
.seekable span { position: absolute; bottom: 0; padding-left: 5px; border-left: 1px solid var(--line-strong); line-height: 18px; height: 24px }
.seekable span.trailing { transform: translateX(-100%); padding: 0 5px 0 0; border-left: 0; border-right: 1px solid var(--line-strong) }
.seekable input[type=range] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; touch-action: none }
.seekable input::-webkit-slider-thumb { width: 1px }
.seekable input::-moz-range-thumb { width: 1px }
.seekable:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px }
.track { position: relative; border-top: 1px solid var(--line) }
.clip, .motion { scroll-margin-top: 30px; position: absolute; overflow: hidden; border-radius: 3px; cursor: grab; touch-action: pan-y; white-space: nowrap }
.clip {
  top: 5px;
  height: 25px;
  background: color-mix(in srgb, var(--label) 18%, var(--panel));
  box-shadow: inset 3px 0 var(--label);
  font-size: 12px;
  font-weight: 550;
  line-height: 23px;
}
.clip span { padding-inline: 10px }
.chosen .clip, .clip:hover {
  box-shadow: inset 0 0 0 1px var(--label), inset 3px 0 var(--label), inset -3px 0 var(--label);
  background: color-mix(in srgb, var(--label) 32%, var(--panel));
}
.clip.hidden { opacity: .45 }
.motion { top: 25px; height: 3px; border-radius: 1px; background: var(--label); pointer-events: none }
.motion.exit { opacity: .6 }
.chosen .motion {
  height: 24px;
  border-radius: 3px;
  background: var(--raised);
  box-shadow: inset 0 0 0 1px var(--line-strong), inset 3px 0 var(--label);
  font-size: 12px;
  line-height: 24px;
  pointer-events: auto;
  opacity: 1;
}
.chosen .motion span { display: block; overflow: hidden; text-overflow: ellipsis; padding-inline: 8px }
.chosen .motion.exit { box-shadow: inset 0 0 0 1px var(--line-strong), inset -3px 0 var(--label) }
.chosen .motion:hover { background: var(--hover) }
.chosen .motion.selected { background: var(--text); color: var(--panel); z-index: 2 }
.motion.selected small { color: inherit }
.edge { position: absolute; inset: 0 auto 0 0; width: min(10px, 35%); cursor: ew-resize }
.edge.end { left: auto; right: 0 }
.head { position: absolute; top: 0; bottom: 0; z-index: 5; width: 1px; background: var(--accent); pointer-events: none }
.head::before { content: ''; position: sticky; display: block; top: 0; width: 11px; height: 11px; margin-left: -5px; background: var(--accent); clip-path: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%) }
@media (max-width: 900px) {
  .timeline { --label-width: 104px }
  .names button, .names .ruler { padding-inline: 9px }
  .tracks { margin-inline: 8px 12px }
}
</style>

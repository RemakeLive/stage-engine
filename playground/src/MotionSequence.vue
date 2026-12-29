<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ChevronRight, Eye, EyeOff, FolderOpen, Infinity as Loop, ListChevronsUpDown, Play, Tag } from '@lucide/vue'
import { exitLength, motionLength, type Layer, type Motion } from '../../src/index.ts'
import { labelOf } from './colors.ts'
import KeyframeTrack from './KeyframeTrack.vue'
import type { Studio } from './studio.ts'

const { studio, snap, zoom = 1 } = defineProps<{ studio: Studio; snap: boolean; zoom?: number }>()
const emit = defineEmits<{ inspect: []; design: [] }>()
const { document, selection, state, run, locked } = studio
const scene = computed(() => document.value.scenes.find(item => item.id === selection.scene))
const length = computed(() => scene.value?.duration || Math.max(3000, ...(scene.value?.layers ?? []).map(layer =>
  layer.end ?? (layer.start ?? 0) + Math.max(0, ...(layer.motions ?? []).map(m => m.repeat === 'infinite' ? m.duration : motionLength(m)))
)) + 500)
const percent = (time: number) => (100 * time / length.value) + '%'
const folded = ref(false)
const expanded = ref<string>()
const holder = ref<HTMLElement>()
const ruler = ref<HTMLElement>()
const width = ref(0)
watch(ruler, (el, _, cleanup) => {
  if (!el) return
  const observer = new ResizeObserver(([entry]) => { width.value = entry!.contentRect.width })
  observer.observe(el)
  cleanup(() => observer.disconnect())
})
const interval = computed(() => {
  const min = length.value / Math.max(1, width.value / 110)
  return [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000].find(v => v >= min)
    ?? Math.ceil(min / 60000) * 60000
})
const marks = computed(() => Array.from({ length: Math.floor(length.value / interval.value) + 1 }, (_, i) => i * interval.value))

// Show the latest position immediately and coalesce superseded player calls.
const preview = ref<number>()
let seeking: number | undefined
function scrub(event: Event) {
  preview.value = (event.target as HTMLInputElement).valueAsNumber
  if (seeking === undefined) commitSeek()
}
async function commitSeek() {
  const time = preview.value
  if (time === undefined || seeking === time) return
  seeking = time
  await run('seek', { scene: selection.scene, time })
  if (seeking !== time) return
  seeking = undefined
  if (preview.value === time) preview.value = undefined
  else commitSeek()
}
function reset() {
  seeking = undefined
  preview.value = undefined
  expanded.value = undefined
  folded.value = false
  drag.value = undefined
}
onBeforeUnmount(reset)
watch([studio.projectRevision, () => selection.scene], reset)
const now = computed(() => preview.value ?? state.value?.active.findLast(item => item.scene === selection.scene)?.time)
const anyVisible = computed(() => scene.value?.layers.some(layer => !layer.hidden))
function visibility(row?: Row) {
  if (!scene.value) return
  if (row) {
    run('update_layer', { scene: selection.scene, layer: row.layer.id, changes: { hidden: row.layer.hidden ? null : true } })
  } else {
    const layers = scene.value.layers.map(layer => ({ ...layer, hidden: anyVisible.value }))
    run('update_scene', { scene: selection.scene, changes: { layers } })
  }
}

type Row = {
  key: string; name: string; color: string; order: number; layer: Layer; motion?: Motion
  index: number | null; marker?: number; origin: number; finish: number; end: number; editable: boolean
}
const master = '#e1df42'
// Track wash and clip swatches for the editor palette. Custom layer colours
// derive their own tones from the foreground in CSS.
const palette: Record<string, [string, string]> = {
  [master]: ['#333229', '#4e4e31'],
  '#a7e752': ['#2f3329', '#434f33'],
  '#83e752': ['#2d3329', '#3d5033'],
  '#24e79b': ['#2b332d', '#334f3f'],
  '#2edbc0': ['#2b322f', '#334d46'],
}
function tone(color: string) {
  const swatch = palette[color.toLowerCase()]
  return { '--label': color, '--shade': swatch?.[0], '--fill': swatch?.[1] }
}

// Optional component metadata can label and order tracks and supply named cues.
const rows = computed(() => {
  const result: Row[] = []
  for (const layer of scene.value?.layers ?? []) {
    const { tracks, markers } = layer.props ?? {}
    const start = layer.start ?? 0, end = Math.min(layer.end ?? length.value, length.value)
    const motions = layer.motions?.length ? layer.motions : [undefined]
    motions.forEach((motion, index) => {
      const entry = Array.isArray(tracks) ? tracks[index] : undefined
      const meta = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {}
      const anchor = motion?.at === 'end' ? end - exitLength(layer) : start
      const origin = anchor + (motion?.delay ?? 0)
      const finish = motion ? anchor + motionLength(motion) : end
      const title = layer.name ?? layer.id
      const name = motion && motions.length > 1 ? title + ' · ' + (motion.target || Object.keys(motion.properties).join(', ')) : title
      result.push({
        layer, motion, index: motion ? index : null, origin, finish, end, key: layer.id + '/' + index,
        name: typeof meta.name === 'string' ? meta.name : name,
        order: typeof meta.order === 'number' ? meta.order : result.length,
        color: typeof meta.color === 'string' && /^#[0-9a-f]{6}$/i.test(meta.color) ? meta.color : labelOf(scene.value, layer.id),
        editable: typeof motion?.at !== 'number' && (motion?.at !== 'end' || layer.end != null || scene.value?.duration != null),
      })
    })
    if (Array.isArray(markers)) markers.forEach((marker, i) => {
      if (!marker || typeof marker !== 'object' || Array.isArray(marker) || typeof marker.name !== 'string' || typeof marker.time !== 'number') return
      result.push({
        key: layer.id + '/cue/' + i, layer, index: null, marker: marker.time, name: marker.name,
        order: typeof marker.order === 'number' ? marker.order : result.length, color: master,
        origin: marker.time, finish: marker.time, end, editable: false,
      })
    })
  }
  return result.sort((a, b) => a.order - b.order)
})
const current = computed(() => rows.value.find(row => row.marker === undefined && row.layer.id === selection.layer
  && row.index === (selection.motion ?? (row.motion ? 0 : null))))
watch(() => current.value?.key, (key, before) => {
  if (expanded.value === before) expanded.value = undefined
  if (key) folded.value = false
  if (key && !drag.value) holder.value?.querySelector('.track-name[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })

function pick(row: Row) {
  if (row.marker !== undefined) {
    if (state.value?.playing) run('pause')
    run('seek', { scene: selection.scene, time: row.marker })
    return
  }
  if (selection.layer !== row.layer.id || selection.motion !== row.index) {
    run('select', { scene: selection.scene, layer: row.layer.id, ...(row.motion && { motion: row.index }) })
  }
  if (row.motion) emit('inspect')
  else emit('design')
}
function unfold(row: Row) {
  expanded.value = expanded.value === row.key ? undefined : row.key
  if (expanded.value) pick(row)
}

type Drag = { id: number; row: Row; edge: 'start' | 'end' | 'move'; x: number; from: number; to: number }
const drag = shallowRef<Drag>()
function bounds(row: Row) {
  const edit = drag.value
  const from = Math.max(0, edit?.row === row ? edit.from : row.origin)
  const to = Math.min(edit?.row === row ? edit.to : row.finish, row.motion ? row.end : length.value)
  return { left: percent(from), width: percent(Math.max(0, to - from)) }
}
function begin(event: PointerEvent, row: Row) {
  if (drag.value || event.button || !event.isPrimary || !row.editable || locked.has(selection.scene + '/' + row.layer.id)) return
  const target = event.currentTarget as HTMLElement
  const handle = (event.target as HTMLElement).dataset.edge
  const edge = handle === 'start' || handle === 'end' ? handle : 'move'
  target.setPointerCapture(event.pointerId)
  drag.value = { row, edge, id: event.pointerId, x: event.clientX, from: row.origin, to: row.finish }
}
function move(event: PointerEvent) {
  const edit = drag.value
  if (!edit || event.pointerId !== edit.id || !width.value) return
  const { row, edge } = edit
  if (Math.abs(event.clientX - edit.x) < 2) {
    drag.value = { ...edit, from: row.origin, to: row.finish }
    return
  }
  const grid = snap && !event.altKey ? 50 : 1
  const delta = Math.round((event.clientX - edit.x) * length.value / width.value / grid) * grid
  const min = row.motion ? row.origin - (row.motion.delay ?? 0) : 0
  const max = row.motion ? row.end : length.value
  const span = Math.min(row.finish, max) - row.origin
  const gap = row.motion ? (row.motion.spread ?? 0) + (typeof row.motion.repeat === 'number' ? row.motion.repeat : 1) : 1
  const cap = edge === 'move' ? Math.max(row.origin, max - span) : row.finish - gap
  const from = edge === 'end' ? row.origin : Math.max(min, Math.min(cap, row.origin + delta))
  const to = edge === 'start' ? row.finish : edge === 'move' ? row.finish + (from - row.origin) : Math.min(max, Math.max(from + gap, row.finish + delta))
  drag.value = { ...edit, from, to }
}
function finish(event: PointerEvent) {
  if (event.pointerId !== drag.value?.id) return
  move(event)
  const { row, from, to, edge } = drag.value
  drag.value = undefined
  if (!rows.value.includes(row) || (from === row.origin && to === row.finish)) return
  const address = { scene: selection.scene, layer: row.layer.id }
  if (!row.motion) {
    run('update_layer', { ...address, changes: { start: from, end: to } })
    return
  }
  const { repeat = 1, spread = 0, delay = 0 } = row.motion
  const changes = {
    ...(edge !== 'end' && { delay: Math.max(0, Math.round(delay + from - row.origin)) }),
    ...(edge !== 'move' && repeat !== 'infinite' && { duration: Math.max(1, Math.round((to - from - spread) / repeat)) }),
  }
  run('update_motion', { ...address, index: row.index, changes })
}
</script>

<template>
  <section v-if="scene" ref="holder" class="sequence" aria-label="Timeline">
    <div class="sheet" :style="{ '--zoom': zoom, '--interval': percent(interval), '--label': master }">
      <div class="line scale">
        <div class="caption">
          <button title="Preview scene" @click="run('preview_scene', { scene: scene.id })"><FolderOpen /></button>
          <span>{{ scene.name || scene.id }}</span>
        </div>
        <div ref="ruler" class="ticks">
          <span v-for="mark in marks" :key="mark" :style="{ left: percent(mark) }">{{ mark }}</span>
          <input type="range" aria-label="Playhead" min="0" :max="length" :value="now ?? 0" @input="scrub" @change="commitSeek">
        </div>
      </div>
      <div class="line" :style="tone(master)">
        <div class="caption">
          <button class="group" :aria-expanded="!folded" @click="folded = !folded"><ListChevronsUpDown />Timeline</button>
          <button :aria-pressed="anyVisible" aria-label="Toggle scene layers" @click="visibility()"><Eye v-if="anyVisible" /><EyeOff v-else /></button>
        </div>
        <div class="plot">
          <button class="block summary" @click="folded = !folded">
            <i class="list" />{{ scene.name || scene.id }}
            <Loop v-if="scene.loop || document.sequence?.loop" />
          </button>
        </div>
      </div>
      <template v-if="!folded">
        <div v-for="row in rows" :key="row.key" class="line" :class="{ selected: current === row, dim: row.marker == null && row.layer.hidden }"
          :style="tone(row.color)">
          <div class="caption child">
            <template v-if="row.marker !== undefined">
              <button class="cue-name" @click="pick(row)"><Tag />label {{ row.name }}</button>
            </template>
            <template v-else>
              <button v-if="row.motion && row.editable && row.motion.duration" class="fold" :aria-expanded="row.key === expanded"
                :aria-label="'Keyframes for ' + row.name" @click="unfold(row)"><ChevronRight /></button>
              <button class="track-name" :title="row.name" :aria-pressed="current === row" @click="pick(row)"><span>{{ row.name }}</span></button>
              <button :aria-label="'Layer visibility for ' + row.name" :aria-pressed="!row.layer.hidden" @click="visibility(row)">
                <EyeOff v-if="row.layer.hidden" /><Eye v-else />
              </button>
            </template>
          </div>
          <div class="plot">
            <button v-if="row.marker !== undefined" class="cue" :style="{ left: percent(row.marker) }" @click="pick(row)">
              <i><Tag /></i>{{ row.name }}
            </button>
            <button v-else class="block" :style="bounds(row)" :data-bar="row.key" :aria-pressed="current === row"
              @click="pick(row)" @pointerdown="begin($event, row)" @pointermove="move" @pointerup="finish" @lostpointercapture="drag = undefined">
              <Play /><i v-if="row.layer.motions && row.layer.motions.length > 1" class="list" /><span>{{ row.name }}</span>
              <template v-if="row.editable && row.motion?.repeat !== 'infinite'"><i data-edge="start" /><i data-edge="end" /></template>
            </button>
          </div>
          <template v-if="expanded === row.key && current === row && row.motion">
            <div class="properties"><span v-for="property in Object.keys(row.motion.properties)" :key="property">{{ property }}</span></div>
            <div class="keys">
              <KeyframeTrack :studio="studio" :layer="row.layer" :motion="row.motion" :origin="row.origin" :length="length" :end="row.end" />
            </div>
          </template>
        </div>
      </template>
      <div class="guide"><i v-if="now != null" :style="{ left: percent(now) }" /></div>
    </div>
  </section>
</template>

<style scoped>
.sequence {
  flex: 1; min-width: 0; min-height: 0; overflow: auto; scrollbar-width: none; isolation: isolate;
  --lane: 23px; --name-width: var(--rail, 286px);
  background: var(--panel); user-select: none; font-size: 13px; line-height: 21px;
}
.sheet { width: calc(var(--name-width) + (100% - var(--name-width)) * var(--zoom)); position: relative; min-height: 100% }
.line {
  display: grid; grid-template-columns: var(--name-width) minmax(0, 1fr); margin-right: 6px;
  --wash: var(--shade, color-mix(in srgb, var(--label) 4.5%, #2a2a27));
  --chip: var(--fill, color-mix(in srgb, var(--label) 15%, #35342f));
  color: var(--label); padding-bottom: 2px;
}
.sequence button {
  display: inline-flex; align-items: center; justify-content: start; padding: 0 6px;
  border: none; border-radius: 3px; background: none; color: inherit; height: 21px;
  min-height: 0; font: inherit; gap: 6px; scroll-margin-top: 24px;
}
.sequence button:hover:enabled { background: var(--hover) }
.sequence button:focus-visible { outline-offset: -2px }
.sequence svg { width: 13px; height: 13px; stroke-width: 2.2 }
.sequence span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.caption, .properties { position: sticky; left: 0; z-index: 3; background: var(--panel) }
.caption { display: grid; align-items: center; grid-template-columns: minmax(0, 1fr) 25px; padding: 0 4px }
.caption.child { grid-template-columns: 24px minmax(0,1fr) 25px; padding-left: 28px }
.caption.child::before {
  content: ''; position: absolute; left: 16px; top: -2px; bottom: 0; width: 1px;
  background: color-mix(in srgb, #e1df42 14%, var(--panel));
}
.caption .group { gap: 12px }
.caption .cue-name { grid-column: 1/3; gap: 11px }
.caption .cue-name svg { opacity: .4; transform: scaleX(-1) }
.caption .track-name { grid-column: 2 }
.caption .fold[aria-expanded=true] svg { transform: rotate(90deg) }
.selected .track-name { background: var(--chip); color: color-mix(in srgb, var(--label) 85%, white) }
.dim .track-name, .dim .block { opacity: .42 }
.properties span { display: block; padding-left: 76px; height: var(--lane); opacity: .8 }
.keys, .plot, .ticks { margin: 0 16px; position: relative; min-width: 0 }
.scale { position: sticky; top: 0; z-index: 4; background: var(--panel); color: var(--text) }
.scale .caption { grid-template-columns: 21px minmax(0, 1fr); padding: 0 6px; gap: 8px }
.scale .caption button { background: var(--hover); padding: 0; justify-content: center }
.scale .caption svg { width: 14px; height: 14px }
.ticks {
  font: 9px/12px 'JetBrains Mono Variable', monospace; color: #8f8378;
  background: linear-gradient(to right,#403e3b 1px,transparent 1px) left 11px / calc(var(--interval) / 10) 8px repeat-x;
}
.ticks span { position: absolute; transform: translateX(-50%) }
.ticks input[type=range] { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; min-width: 0; margin: 0; cursor: ew-resize; touch-action: none }
.ticks input::-webkit-slider-thumb { width: 1px }
.ticks input::-moz-range-thumb { width: 1px }
.ticks:focus-within { outline: 1px solid var(--label) }
.plot {
  height: 21px; background: linear-gradient(to right, var(--panel) 1px, transparent 1px) 0 0 / var(--interval) 100%, var(--wash);
  box-shadow: 16px 0 var(--wash), -16px 0 var(--wash);
}
.plot .block {
  position: absolute; top: 0; width: 100%; justify-content: start; overflow: hidden; background: var(--chip);
  gap: 6px; padding: 0; cursor: grab; touch-action: none;
}
.plot .block > :first-child { margin-left: 10px }
.plot .summary { cursor: pointer }
.plot .summary svg { margin-left: auto; margin-right: 9px }
.plot .list {
  flex: none; width: 11px; height: 9px;
  background: linear-gradient(currentColor 0 0) left 1px / 7px 1px,
    linear-gradient(currentColor 0 0) right 4px / 7px 1px, linear-gradient(currentColor 0 0) 2px 7px / 7px 1px;
  background-repeat: no-repeat;
}
.plot .block:hover:enabled { background: color-mix(in srgb,var(--label) 28%,var(--panel)) }
.selected .plot .block, .selected .plot .block:hover:enabled { background: var(--label); color: #181817 }
.block [data-edge] { position: absolute; inset: 0 auto 0 0; width: min(9px, 40%); cursor: ew-resize }
.block [data-edge=end] { left: auto; right: 0 }
.selected [data-edge]::before, [data-edge]:hover::before {
  content: ''; position: absolute; inset: 3px; border-radius: 1px; background: #fed; box-shadow: 0 0 0 1px #25242399;
}
.plot .cue { position: absolute; padding: 0; transform: translateX(-9px); gap: 7px }
.cue i { display: grid; place-items: center; width: 16px; height: 16px; background: var(--chip); transform: rotate(45deg); border-radius: 2px }
.cue svg { transform: scaleX(-1) rotate(45deg); width: 11px; height: 11px }
.guide { position: absolute; inset: 11px 22px 0 calc(var(--name-width) + 16px); z-index: 2; pointer-events: none; background: linear-gradient(#ffeedd40 50%,transparent 0) left / 1px 4px repeat-y, linear-gradient(#ffeedd40 50%,transparent 0) right / 1px 4px repeat-y }
.guide i { position: absolute; width: 1px; background: #ff3c50; top: -11px; bottom: 0 }
:root[data-theme=light] .line {
  --wash: color-mix(in srgb,var(--label) 8%,var(--panel)); --chip: color-mix(in srgb,var(--label) 22%,var(--panel));
  color: color-mix(in srgb,var(--label) 33%,#141210);
}
:root[data-theme=light] .track-name { color: inherit }
@media (max-width: 900px) {
  .sequence { --name-width: 125px }
  .caption.child { padding-left: 0; padding-right: 0 }
  .caption.child::before { display: none }
  .properties span { padding-left: 28px }
}
</style>

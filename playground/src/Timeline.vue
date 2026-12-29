<script setup lang="ts">
import { t } from './i18n.ts'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { exitLength, motionLength, type Layer } from '../../src/index.ts'
import { ChevronRight, Eye, EyeOff, FolderOpen, ListTree, Repeat } from '@lucide/vue'
import KeyframeTrack from './KeyframeTrack.vue'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const { document, selection, run, state, locked } = studio
const tracks = ref<HTMLElement>()
watch([tracks, () => selection.scene, () => selection.layer, () => selection.motion], () => {
  const row = tracks.value?.querySelector('.track.chosen')
  const target = row?.querySelector('.motion.selected') ?? row?.querySelector('.clip')
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })
const drag = ref<{ layer: string; motion: number | null; edge: 'move' | 'start' | 'end'; delta: number }>()

const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const length = computed(() => {
  if (!scene.value) return 0
  if (scene.value.duration) return scene.value.duration
  const ends = scene.value.layers.map(layer => (layer.end ?? (layer.start ?? 0) + Math.max(0, ...(layer.motions ?? []).map(motion => (motion.repeat === 'infinite' ? motion.duration : motionLength(motion))))))
  return Math.max(3000, ...ends) + 500
})
// A local seek waits on the isolated player. Keep only the latest intent
// while it replies and enqueue the final position immediately on release.
type Seek = { scene: string; time: number }
const pending = shallowRef<Seek>()
let seeking: Seek | undefined
function scrub(event: Event) {
  pending.value = { scene: selection.scene, time: (event.target as HTMLInputElement).valueAsNumber }
  if (!seeking) flushSeek()
}
async function flushSeek() {
  const request = pending.value
  if (!request || request === seeking) return
  seeking = request
  await run('seek', request)
  if (seeking !== request) return
  seeking = undefined
  if (pending.value === request) pending.value = undefined
  else flushSeek()
}
function clearSeek() {
  pending.value = undefined
  seeking = undefined
}
onBeforeUnmount(clearSeek)
watch([() => selection.scene, document], clearSeek)
const now = computed(() => {
  if (pending.value) return pending.value.time
  const active = state.value?.active.findLast(item => item.scene === scene.value?.id)
  return active ? Math.min(active.time, length.value) : null
})
const layers = computed(() => [...(scene.value?.layers ?? [])].reverse())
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
    const label = String(time)
    const trailing = index > 0 && width.value - index * spacing < label.length * 7 + 6
    return { left: percent(time), trailing, label: trailing && spacing < 84 ? '' : label }
  })
})

const bounds = (layer: Layer) => {
  let start = layer.start ?? 0
  let end = Math.min(layer.end ?? length.value, length.value)
  if (drag.value?.layer === layer.id && drag.value.motion === null) {
    if (drag.value.edge !== 'end') start = Math.max(0, start + drag.value.delta)
    if (drag.value.edge !== 'start') end += drag.value.delta
  }
  return { start, end }
}

const laneHeight = 23
const collapsed = ref(false)
const folds = ref(new Map<string, boolean>())
watch([studio.projectRevision, () => selection.scene], () => {
  collapsed.value = false
  folds.value.clear()
})
watch([() => selection.layer, () => selection.motion], () => {
  if (selection.layer) {
    collapsed.value = false
    folds.value.delete(selection.layer)
  }
})
function toggleMotion(layer: string, index: number) {
  const open = selection.layer === layer && selection.motion === index
  run('select', { scene: selection.scene, layer, ...(!open && { motion: index }) })
}
const seconds = (ms: number) => `${Math.round(ms) / 1000} s`

// Cache the rows separately from the playhead. The keyframes describe the
// first cycle, whereas the motion bar includes stagger and all repetitions.
const rows = computed(() => layers.value.map(layer => {
  const chosen = layer.id === selection.layer
  const { start, end } = bounds(layer)
  const anchor = end - exitLength(layer)
  const expanded = folds.value.get(layer.id) ?? chosen
  let height = laneHeight
  const motions = (layer.motions ?? []).map((motion, i) => {
    const selected = chosen && selection.motion === i
    const moving = drag.value?.layer === layer.id && drag.value.motion === i ? drag.value : undefined
    const delay = Math.max(0, (motion.delay ?? 0) + (moving?.edge === 'move' ? moving.delta : 0))
    const origin = (motion.at === 'end' ? anchor : start) + delay
    const span = motionLength(motion) - (motion.delay ?? 0) + (moving?.edge === 'end' ? moving.delta : 0)
    const left = Math.max(0, Math.min(origin, length.value))
    const width = Math.max(0, Math.min(origin + span, end) - left)
    const style = { left: percent(left), width: percent(width), ...(expanded && { top: `${height}px` }) }
    const absolute = typeof motion.at !== 'number' && (motion.at !== 'end' || layer.end != null || scene.value?.duration != null)
    const properties = Object.keys(motion.properties)
    const lanes = expanded && selected && absolute && motion.duration > 0 ? properties : []
    const target = motion.target && motion.target !== 'root' ? motion.target : ''
    const when = typeof motion.at === 'number' ? t('Paso {step}', { step: motion.at }) : motion.at === 'end' ? t('Salida') : ''
    const title = [when, target || properties.join(', ') || t('capa')].filter(Boolean).join(' · ')
    const label = target && properties.length ? `${title} · ${properties.join(', ')}` : title
    const laneTop = height + laneHeight
    if (expanded) height = laneTop + lanes.length * laneHeight
    return { motion, i, selected, style, origin, title, label, lanes, laneTop }
  })
  return { layer, chosen, expanded, motions, start, end, style: { height: `${height}px`, '--label': labelOf(scene.value, layer.id) } }
}))

function grab(event: PointerEvent, layer: Layer, motion: number | null, edge: 'move' | 'start' | 'end') {
  if (event.button || !event.isPrimary) return
  const place = { scene: selection.scene, layer: layer.id }
  const origin = event.clientX
  const fixed = locked.has(`${selection.scene}/${layer.id}`)
  const scale = length.value / tracks.value!.clientWidth
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  const move = ({ clientX }: PointerEvent) => {
    if (!fixed && (drag.value || Math.abs(clientX - origin) > 3)) drag.value = { layer: layer.id, motion, edge, delta: Math.round(((clientX - origin) * scale) / 50) * 50 }
  }
  const finish = async () => {
    target.removeEventListener('pointercancel', cancel)
    target.removeEventListener('pointermove', move)
    if (!target.isConnected || scene.value?.id !== place.scene) {
      drag.value = undefined
      return
    }
    const { delta = 0 } = drag.value ?? {}
    // Expanding a motion row on pointerdown would move the clip during the drag.
    if (selection.layer !== layer.id || selection.motion !== motion) run('select', { ...place, ...(motion !== null && { motion }) })
    if (delta && motion !== null) {
      const row = layer.motions![motion]!
      await run('update_motion', { ...place, index: motion, changes: edge === 'move' ? { delay: Math.max(0, (row.delay ?? 0) + delta) } : { duration: Math.max(50, row.duration + delta) } })
    } else if (delta) {
      const { start, end } = bounds(layer)
      const kept = layer.end === undefined && edge !== 'end'
      await run('update_layer', { ...place, changes: { ...(edge !== 'end' && { start }), ...(!kept && edge !== 'start' && { end: Math.max(start + 50, end) }) } })
    }
    drag.value = undefined
  }
  function cancel() {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('lostpointercapture', finish)
    drag.value = undefined
  }
  target.addEventListener('pointercancel', cancel, { once: true })
  target.addEventListener('pointermove', move)
  target.addEventListener('lostpointercapture', finish, { once: true })
}

// A closed scene reads as zero. Native range controls emit no input
// when the user chooses that same position again.
function openAtStart(event: Event) {
  if (scene.value && now.value === null && (event.target as HTMLInputElement).valueAsNumber === 0) {
    run('seek', { scene: scene.value.id, time: 0 })
  }
}

</script>

<template>
  <section v-if="scene" class="timeline" :style="{ '--lane': `${laneHeight}px` }" :aria-label="t('Línea de tiempo')">
    <div class="names">
      <div class="ruler" :title="scene.name ?? scene.id"><FolderOpen /> <span>{{ scene.name ?? scene.id }}</span></div>
      <div class="master">
        <span class="toggle" role="button" tabindex="0" :aria-label="t('Línea de tiempo')" :aria-expanded="!collapsed"
          @click="collapsed = !collapsed" @keydown.enter.stop.prevent="collapsed = !collapsed" @keydown.space.stop.prevent="collapsed = !collapsed"><ChevronRight /></span>
        <span>{{ t('Línea de tiempo') }}</span>
        <small>{{ now === null ? t('Cerrada') : Math.round(now) + ' ms' }}</small>
      </div>
      <div v-for="{ layer, chosen, expanded, motions, style } in rows" v-show="!collapsed" :key="layer.id" :style="style" class="name-row">
        <div class="layer-line" :class="{ hidden: layer.hidden }">
          <span v-if="motions.length" class="toggle" role="button" tabindex="0" :aria-expanded="expanded"
            :aria-label="`${t('Movimientos de la capa')} · ${layer.id}`"
            @click="folds.set(layer.id, !expanded)" @keydown.enter.stop.prevent="folds.set(layer.id, !expanded)" @keydown.space.stop.prevent="folds.set(layer.id, !expanded)"><ChevronRight /></span>
          <button :aria-pressed="chosen" @click="run('select', { scene: scene.id, layer: layer.id })">
            <span :title="layer.name ?? layer.id">{{ layer.name ?? layer.id }}</span>
          </button>
          <label class="toggle" :title="t(layer.hidden ? 'Mostrar' : 'Ocultar')">
            <input type="checkbox" :aria-label="t(layer.hidden ? 'Mostrar {name}' : 'Ocultar {name}', { name: layer.name ?? layer.id })" :checked="!layer.hidden"
              @change="run('update_layer', { scene: scene.id, layer: layer.id, changes: { hidden: layer.hidden ? null : true } })">
            <EyeOff v-if="layer.hidden" /><Eye v-else />
          </label>
        </div>
        <template v-if="expanded">
          <template v-for="item in motions" :key="item.i">
            <label class="branch" :for="`timeline-motion-${layer.id}-${item.i}`" :class="{ selected: item.selected }" :title="item.label"
              @click.prevent="toggleMotion(layer.id, item.i)">{{ item.lanes.length ? item.title : item.label }}</label>
            <div v-for="property in item.lanes" :key="property" class="property" :title="property">{{ property }}</div>
          </template>
        </template>
      </div>
    </div>
    <div ref="tracks" class="tracks" :style="{ '--interval': percent(interval) }">
      <div class="ruler seekable">
        <span v-for="mark in marks" :key="mark.left" :style="{ left: mark.left }" :class="{ trailing: mark.trailing }" aria-hidden="true">{{ mark.label }}</span>
        <input type="range" min="0" :max="length" :value="now ?? 0"
          :aria-label="t('Mover el cabezal')" :aria-valuetext="now === null ? t('Cerrada') : `${(now / 1000).toFixed(3)} s`"
          @keydown.home="openAtStart" @click="openAtStart"
          @input="scrub" @change="flushSeek">
      </div>
      <div class="master summary-bar"><ListTree /><span>{{ t('Línea de tiempo') }}</span><Repeat v-if="scene.loop || document.sequence?.loop" :aria-label="t('Repetir en bucle')" /></div>
      <div v-for="{ layer, chosen, expanded, motions, start, end, style } in rows" v-show="!collapsed" :key="layer.id" class="track" :class="{ chosen, expanded, active: chosen && selection.motion === null }" :style="style">
        <div class="clip" :class="{ hidden: layer.hidden }" :data-bar="layer.id" :title="layer.name ?? layer.id" :style="{ left: percent(start), width: percent(end - start) }" @pointerdown="grab($event, layer, null, 'move')">
          <span>{{ layer.name ?? layer.id }}</span><small>{{ seconds(end - start) }}</small>
          <i class="edge" @pointerdown.stop="grab($event, layer, null, 'start')" /><i class="edge end" @pointerdown.stop="grab($event, layer, null, 'end')" />
        </div>
        <template v-for="item in motions" :key="item.i">
          <button class="motion" :id="expanded ? `timeline-motion-${layer.id}-${item.i}` : undefined" :class="{ selected: item.selected, exit: item.motion.at === 'end' }" :style="item.style" :aria-label="item.label" :title="item.label"
            :aria-pressed="item.selected" :disabled="!expanded" @pointerdown="grab($event, layer, item.i, 'move')"
            @click="!$event.detail && toggleMotion(layer.id, item.i)">
            <template v-if="expanded">
              <span>{{ item.title }}</span><small>{{ seconds(item.motion.duration) }}<template v-if="item.motion.repeat"> × {{ item.motion.repeat === 'infinite' ? '∞' : item.motion.repeat }}</template></small>
              <i class="edge end" @pointerdown.stop="grab($event, layer, item.i, 'end')" />
            </template>
          </button>
          <div v-if="item.lanes.length" class="lanes" :style="{ top: `${item.laneTop}px` }">
            <KeyframeTrack :studio="studio" :layer="layer" :motion="item.motion" :origin="item.origin" :length="length" :end="end" />
          </div>
        </template>
      </div>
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
  grid-template-columns: var(--rail, 158px) minmax(0, 1fr);
  overflow: auto;
  user-select: none;
  background: var(--panel);
  font-size: 12px;
  --master: #e7d54a;
}
.ruler {
  position: sticky;
  top: 0;
  z-index: 4;
  height: 27px;
  background: var(--panel);
  color: var(--muted);
}
.names { min-width: 0; background: var(--panel); border-right: 1px solid var(--line) }
.names .ruler, .master { display: flex; align-items: center; gap: 6px; min-width: 0 }
.names .ruler { padding: 0 10px; color: var(--text) }
.names svg, .master svg { width: 14px; height: 14px }
.names span, .summary-bar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.master { height: var(--lane); color: var(--master) }
.names .master { padding-inline: 5px 8px; gap: 3px }
.names .master small { margin-left: auto; font-size: 10px; white-space: nowrap; font-variant-numeric: tabular-nums }
.summary-bar { padding: 0 8px; background: color-mix(in srgb, var(--master) 16%, transparent); border-block: 1px solid var(--panel); border-radius: 3px }
.summary-bar svg:last-child { margin-left: auto }
.name-row { min-width: 0; overflow: hidden; color: var(--label) }
.layer-line { display: grid; grid-template-columns: 22px minmax(0,1fr) 24px; padding-inline: 16px 6px; height: var(--lane) }
.layer-line.hidden { opacity: .55 }
.toggle { display: grid; place-items: center; height: var(--lane); width: 100%; position: relative; cursor: pointer; border-radius: 3px }
.master .toggle { width: 22px; flex: none }
.toggle[aria-expanded=true] svg { transform: rotate(90deg) }
.toggle input[type=checkbox] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer }
.toggle:hover, .toggle:has(:focus-visible), .toggle:focus-visible { background: var(--hover); outline-offset: -2px }
.names button {
  grid-column: 2; justify-content: start; color: inherit; min-height: 0; border-radius: 3px; padding: 0 6px;
  background: none; font-weight: 500; height: var(--lane); scroll-margin-top: 27px;
}
.names button[aria-pressed=true] { background: color-mix(in srgb, var(--label) 20%, transparent); font-weight: 650 }
.names button:focus-visible { outline-offset: -2px }
.branch, .property {
  display: block; height: var(--lane); line-height: var(--lane); white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; padding-inline: 22px 8px;
}
.branch { cursor: pointer; position: relative; margin-left: 38px; margin-right: 30px; border-radius: 3px }
.branch::before { content: ''; position: absolute; top: 9px; left: 7px; width: 5px; height: 5px; border: solid currentColor; border-width: 1.5px 1.5px 0 0; transform: rotate(45deg) }
.branch.selected::before { transform: rotate(135deg) }
.branch:hover { background: var(--hover) }
.branch.selected { background: color-mix(in srgb, var(--label) 26%, transparent) }
.property { padding-left: 79px; font: 11px/var(--lane) 'JetBrains Mono Variable', monospace; color: var(--muted) }
.lanes { position: absolute; left: 0; right: 0 }
.tracks {
  position: relative;
  margin-inline: 14px 16px;
  min-width: 0;
  background: linear-gradient(to right, var(--line) 1px, transparent 1px) left top / var(--interval) 100%;
}
.seekable { font-size: 10px; font-variant-numeric: tabular-nums; background: linear-gradient(to right, var(--line-strong) 1px, transparent 1px) left bottom / calc(var(--interval) / 10) 4px repeat-x, var(--panel) }
.seekable span { position: absolute; bottom: 0; padding-left: 5px; border-left: 1px solid var(--line-strong); line-height: 16px; height: 22px }
.seekable span.trailing { transform: translateX(-100%); padding: 0 5px 0 0; border-left: 0; border-right: 1px solid var(--line-strong) }
.seekable input[type=range] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; touch-action: none }
.seekable input::-webkit-slider-thumb { width: 1px }
.seekable input::-moz-range-thumb { width: 1px }
.seekable:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px }
.track { position: relative; box-shadow: inset 0 1px var(--line); background: color-mix(in srgb, var(--label) 3%, transparent) }
.clip, .motion {
  display: flex; align-items: center; justify-content: start; gap: 4px; padding: 0; min-height: 0;
  position: absolute; scroll-margin-top: 27px; height: calc(var(--lane) - 2px); overflow: hidden;
  border-radius: 3px; cursor: grab; touch-action: none; white-space: nowrap; color: var(--label);
  background: color-mix(in srgb, var(--label) 20%, var(--panel)); font-size: 12px; font-weight: 500;
}
.clip { top: 1px }
.clip span, .motion span { margin-left: 11px; overflow: hidden; text-overflow: ellipsis }
.clip small, .motion small { margin-inline: auto 11px; color: inherit; font-size: 10px; font-variant-numeric: tabular-nums; opacity: .85 }
.clip.hidden { opacity: .45 }
.motion:disabled { top: 20px; height: 2px; pointer-events: none; background: var(--label); opacity: .4 }
.motion:enabled { margin-top: 1px }
.motion.exit:enabled { background: color-mix(in srgb, var(--label) 13%, var(--panel)) }
.clip:hover, .motion:hover:enabled { background: color-mix(in srgb, var(--label) 30%, var(--panel)) }
.active .clip, .motion.selected:enabled { background: var(--label); color: #181711 }
.edge { position: absolute; inset: 0 auto 0 0; width: min(10px, 35%); cursor: ew-resize }
.edge.end { left: auto; right: 0 }
.active .edge::before, .motion.selected .edge::before, .edge:hover::before {
  content: ''; position: absolute; inset: 4px auto 4px 3px; width: 2px; border-radius: 2px; background: currentColor;
}
.edge.end::before { left: auto; right: 3px }
.head { position: absolute; top: 0; bottom: 0; z-index: 5; width: 1px; background: #fa635e; pointer-events: none }
.head::before { content: ''; position: sticky; display: block; top: 0; width: 10px; height: 10px; margin-left: -4.5px; background: #fa635e; clip-path: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%) }
:root[data-theme=light] .timeline { --master: #856615 }
:root[data-theme=light] .timeline :is(.name-row,.clip,.motion) { color: color-mix(in srgb, var(--label) 33%, #141210) }
:root[data-theme=light] .timeline :is(.active .clip,.motion.selected) { color: #181711 }
@media (max-width: 900px) {
  .timeline { grid-template-columns: 112px minmax(0, 1fr) }
  .layer-line { padding: 0; grid-template-columns: 18px minmax(0,1fr) 20px }
  .names button { padding-inline: 2px }
  .names .master small, .clip small, .motion small { display: none }
  .tracks { margin-inline: 8px 12px }
  .branch { margin: 0; padding-inline: 21px 4px }
  .property { padding-left: 32px }
}
</style>

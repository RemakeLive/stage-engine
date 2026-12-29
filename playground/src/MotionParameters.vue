<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronsUpDown, ChevronDown, Crosshair, Diamond, GitFork, Move, PanelLeft, Pencil, Spline, X } from '@lucide/vue'
import { createTracks, easings, exitLength, parseEasing, sampleTracks, type Motion, type MotionStop, type MotionValue } from '../../src/index.ts'
import type { Studio } from './studio.ts'
import { isTimeline } from './position.ts'
import { t } from './i18n.ts'

const { studio } = defineProps<{ studio: Studio }>()
const emit = defineEmits<{ close: []; design: [] }>()
const { document, selection, run, state, locked } = studio
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const layer = computed(() => scene.value?.layers.find(row => row.id === selection.layer))
const index = computed(() => selection.motion ?? 0)
const motion = computed(() => layer.value?.motions?.[index.value])
const place = () => ({ scene: selection.scene, layer: selection.layer })
const change = (changes: object) => run('update_motion', { ...place(), index: index.value, changes })
const patch = (changes: object) => run('update_layer', { ...place(), changes })
const paused = () => { if (state.value?.playing) run('pause') }
// A layer can expose separate names for its entrance and exit in the timeline.
const track = computed(() => {
  const list = layer.value?.props?.tracks
  const item = Array.isArray(list) ? list[index.value] : undefined
  if (item && typeof item === 'object' && !Array.isArray(item) && typeof item.name === 'string') return item
})
function rename(value: string) {
  const list = layer.value?.props?.tracks
  if (!track.value || !Array.isArray(list)) return patch({ name: value || null })
  const tracks = [...list]
  tracks[index.value] = { ...track.value, name: value || layer.value!.id }
  return patch({ props: { ...layer.value?.props, tracks }, ...(tracks.length === 1 && { name: value || null }) })
}
const target = computed(() => {
  const selector = layer.value?.props?.selector
  return typeof selector === 'string' ? selector : [layer.value?.component, motion.value?.target].filter(Boolean).join('.')
})
const start = computed(() => {
  const row = layer.value
  if (!row || !motion.value || typeof motion.value.at === 'number') return
  const end = row.end ?? scene.value?.duration
  const base = motion.value.at === 'end' ? end == null ? undefined : end - exitLength(row) : row.start ?? 0
  if (base !== undefined) return base + (motion.value.delay ?? 0)
})

// Sample the same tracks as the player, including alternate cycles and per-stop easing.
const tracks = computed(() => {
  const m = motion.value
  if (!m) return
  const current: Motion = { ...m, at: 'start', delay: 0, target: 'values' }
  const progress: Motion = { ...current, target: 'clock', ease: 'linear', properties: { offset: [0, 1] } }
  return createTracks([current, progress])
})
// A non-alternating repeat wraps to zero at exactly one duration. Stay
// inside the first cycle, within the inspector's keyframe tolerance.
const frameTolerance = 1e-6
const endOffset = computed(() => !motion.value?.alternate && (motion.value?.repeat ?? 1) !== 1
  ? 1 - frameTolerance / 10 : 1)
const clock = computed(() => {
  const active = state.value?.active.findLast(row => row.scene === selection.scene)
  const end = scene.value?.duration
  let time = active?.time ?? 0
  // seekScene reserves the exact chapter boundary for the next scene.
  if (end && time === end - 1 && start.value !== undefined && motion.value
    && start.value + motion.value.duration === end && isTimeline(document.value)
    && document.value.sequence!.scenes.at(-1) !== selection.scene) {
    time = start.value + endOffset.value * motion.value.duration
  }
  return { time: time - (start.value ?? 0), leaving: null, steps: [] }
})
const progress = computed(() => Number(sampleTracks(tracks.value?.get('clock')?.get('offset') ?? [], clock.value) ?? 0))
const round = (n: number) => Number(n.toFixed(4))
const rows = computed(() => Object.entries(motion.value?.properties ?? {}).map(([key, stops]) => {
  const frames = stops.map((stop, i): MotionStop & { offset: number } => ({
    ...(typeof stop === 'object' ? stop : { value: stop }),
    offset: typeof stop === 'object' && stop.offset !== undefined ? stop.offset : i / (stops.length - 1),
  }))
  const here = frames.findIndex(f => Math.abs(f.offset - progress.value) < frameTolerance)
  // Use the actual stop value even when a stepped curve hasn't jumped yet.
  const value = endOffset.value < 1 && frames[here]?.offset === 1
    ? frames[here].value : sampleTracks(tracks.value?.get('values')?.get(key) ?? [], clock.value) ?? ''
  return { key, value: typeof value === 'number' ? round(value) : value, frames, here }
}))
type Row = (typeof rows.value)[number]

function editFrame(row: Row, value?: MotionValue) {
  if (!motion.value) return
  const { frames, key, here } = row
  // Resolve automatic offsets before inserting or deleting so the other stops stay put.
  const values = [...frames]
  if (here < 0) {
    values.push({ value: value ?? row.value, offset: progress.value })
    values.sort((a, b) => a.offset - b.offset)
  } else if (value !== undefined) values[here] = { ...values[here]!, value }
  else if (here > 0 && here < values.length - 1) values.splice(here, 1)
  else return
  change({ properties: { ...motion.value.properties, [key]: values } })
}
function seek(offset: number) {
  if (start.value === undefined || !motion.value) return
  paused()
  const time = start.value + (offset === 1 ? endOffset.value : offset) * motion.value.duration
  run('seek', { scene: selection.scene, time: Math.min(Math.max(0, time), scene.value?.duration ?? Infinity) })
}
const framesOpen = ref(false)
const names = ['x', 'y', 'z', 'rotate', 'rotateX', 'rotateY', 'rotateZ', 'scale', 'scaleX', 'scaleY', 'opacity', 'blur']
function addProperty(input: HTMLSelectElement) {
  const key = input.value
  input.value = ''
  if (!key) return
  const initial = key.startsWith('scale') || key === 'opacity' ? 1 : 0
  const properties = { ...motion.value?.properties, [key]: [initial, initial] }
  if (motion.value) change({ properties })
  else run('add_motion', { ...place(), motion: { duration: 1000, properties } })
}

const curves = computed(() => [...new Set([motion.value?.ease ?? 'outCubic', ...easings, 'spring(0.5)', 'steps(6)'])])
const line = computed(() => {
  const curve = parseEasing(curves.value[0]!)!
  return 'M' + Array.from({ length: 65 }, (_, i) => (i * 136 / 64) + ' ' + (18 - curve(i / 64) * 15)).join('L')
})
const loop = computed(() => motion.value?.repeat === 'infinite' ? -1 : (motion.value?.repeat ?? 1) - 1)
// Only display unsupported settings if the source project supplies them.
function reference(key: string) {
  const fields = layer.value?.props?.reference
  const value = fields && typeof fields === 'object' && !Array.isArray(fields) && key in fields
    ? (fields as Record<string, unknown>)[key] : undefined
  return typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string' ? [{key, value}] : []
}
type Parameter = {key: string; value: string | number | boolean; toggle?: () => void; set?: (value: number) => void}
const parameters = computed<Parameter[]>(() => [
  { key: 'duration', value: motion.value?.duration ?? 0, set: (n: number) => change({ duration: n }) },
  { key: 'delay', value: motion.value?.delay ?? 0, set: (n: number) => change({ delay: n || null }) },
  { key: 'ease', value: motion.value?.ease ?? 'outCubic' },
  { key: 'loop', value: loop.value, set: (n: number) => change({ repeat: n < 0 ? 'infinite' : n ? n + 1 : null }) },
  ...reference('loopDelay'),
  { key: 'alternate', value: !!motion.value?.alternate, toggle: () => change({ alternate: !motion.value?.alternate }) },
  { key: 'muted', value: !!layer.value?.hidden, toggle: () => patch({ hidden: layer.value?.hidden ? null : true }) },
  ...reference('reversed'),
  ...reference('autoplay'),
  ...reference('playbackEase'),
  { key: 'playbackRate', value: state.value?.rate ?? 1, set: (rate: number) => run('set_rate', { rate }) },
  ...reference('frameRate'),
  ...reference('composition'),
  { key: 'time position', value: start.value ?? '—',
    ...(start.value !== undefined && motion.value?.at !== 'end' && {
      set: (n: number) => change({ delay: Math.max(0, n - (layer.value?.start ?? 0)) || null }),
    }) },
])
function commit(input: HTMLInputElement, previous: number | string, set: (value: number) => void) {
  if (input.validity.valid && Number.isFinite(input.valueAsNumber)) set(input.valueAsNumber)
  else input.value = String(previous)
}

function focusField(e: MouseEvent) {
  if (!e.detail) (e.currentTarget as HTMLElement).parentElement?.querySelector('input')?.select()
}

// One undo entry per complete gesture, even on high-frequency pointer devices.
function scrub(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const handle = event.currentTarget as HTMLElement
  const field = handle.parentElement?.querySelector('input')
  if (!field || field.disabled) return
  event.preventDefault()
  paused()
  handle.setPointerCapture(event.pointerId)
  const before = field.value
  const move = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return
    const delta = Math.round((event.clientY - e.clientY) / 3)
    const step = field.step === 'any' ? 0.1 : Number(field.step)
    field.value = String(round(Number(before) + step * delta * (e.shiftKey ? 10 : 1)))
  }
  const finish = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', finish)
    handle.removeEventListener('lostpointercapture', finish)
    if (e.type !== 'pointerup') field.value = before
    else if (field.value !== before) field.dispatchEvent(new Event('change'))
    else field.select()
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', finish)
  handle.addEventListener('lostpointercapture', finish)
}
</script>

<template>
  <section class="motion-parameters" aria-label="Motion inspector">
    <header>
      <button :aria-label="t('Cerrar')" :title="t('Cerrar')" @click="emit('close')"><X /></button>
      <button :aria-label="t('Diseño')" :title="t('Diseño')" @click="emit('design')"><PanelLeft /></button>
      <strong>{{ scene?.name ?? scene?.id }}</strong>
    </header>
    <div v-if="layer" class="scroll" :key="layer.id + ':' + index" :inert="locked.has(selection.scene + '/' + layer.id)">
      <details open>
        <summary>Target <ChevronDown /></summary>
        <div class="row">
          <span>controls</span>
          <div class="buttons">
            <button title="Transform layer" aria-label="Transform layer" @click="emit('design')"><Move /></button>
            <button title="Go to start" aria-label="Go to start" :disabled="start == null" @click="seek(0)"><Crosshair /></button>
            <button title="Go to end" aria-label="Go to end" :disabled="start == null" @click="seek(1)"><Spline /></button>
            <button title="Show keyframes" aria-label="Show keyframes" :aria-pressed="framesOpen" @click="framesOpen = !framesOpen"><GitFork /></button>
          </div>
        </div>
        <div class="row read"><span>selector</span><code>{{ target }}</code></div>
        <template v-for="row in rows" :key="row.key">
          <div class="row">
            <span>{{ row.key }}</span>
            <div class="control">
              <button :title="row.here < 0 ? 'Insert keyframe' : 'Remove keyframe'" :aria-label="'Keyframe ' + row.key"
                :aria-pressed="row.here >= 0" :disabled="row.here === 0 || row.here === row.frames.length - 1" @click="editFrame(row)"><Diamond /></button>
              <div class="number">
                <input :type="typeof row.value === 'number' ? 'number' : 'text'" :step="typeof row.value === 'number' ? 'any' : undefined"
                  :aria-label="row.key" :value="row.value" @focus="paused" @keydown.enter="($event.target as HTMLInputElement).blur()"
                  @change="typeof row.value === 'number' ? commit($event.target as HTMLInputElement, row.value, value => editFrame(row, value)) : editFrame(row, ($event.target as HTMLInputElement).value)">
              </div>
              <button v-if="typeof row.value === 'number'" :aria-label="'Adjust ' + row.key" title="Drag vertically to adjust" class="spinner" @pointerdown="scrub" @click="focusField"><ChevronsUpDown /></button>
            </div>
          </div>
          <div v-if="framesOpen" class="frames">
            <button v-for="(frame, i) in row.frames" :key="i" :disabled="start == null" :aria-pressed="row.here === i" @click="seek(frame.offset)">{{ round(frame.offset * 100) }}%</button>
          </div>
        </template>
        <select class="add-property" aria-label="Add property" @change="addProperty($event.target as HTMLSelectElement)">
          <option disabled selected value="">Add property</option>
          <option v-for="name in names.filter(key => !motion?.properties[key])" :key="name">{{ name }}</option>
        </select>
      </details>
      <details v-if="motion" open>
        <summary>Parameters <ChevronDown /></summary>
        <div class="row">
          <span>id</span><input :value="track?.name ?? layer.name ?? layer.id" aria-label="id" @keydown.enter="($event.target as HTMLInputElement).blur()" @change="rename(($event.target as HTMLInputElement).value)">
        </div>
        <div v-for="param in parameters" :key="param.key" class="row"
          :class="{ faint: !['ease', 'duration', 'time position'].includes(param.key) && ((!param.set && !param.toggle) || !param.value || param.key === 'playbackRate' && param.value === 1) }">
          <span>{{ param.key }}</span>
          <div v-if="param.key === 'ease'" class="control">
            <div class="curve-field">
              <svg viewBox="0 0 136 21" preserveAspectRatio="none" aria-hidden="true"><path :d="line" /></svg>
              <select aria-label="ease" :value="param.value" @change="change({ ease: ($event.target as HTMLSelectElement).value })">
                <option v-for="curve in curves" :key="curve">{{ curve }}</option>
              </select>
            </div>
            <button aria-label="Cycle easing" @click="change({ ease: easings[(easings.indexOf(String(param.value)) + 1) % easings.length] })"><ChevronsUpDown /></button>
          </div>
          <div v-else-if="param.set" class="control">
            <div class="number" :class="{ plain: param.key === 'time position' }">
              <input type="number" :min="param.key === 'loop' ? -1 : param.key === 'playbackRate' ? 0.01 : 0"
                :step="param.key === 'playbackRate' ? 0.01 : 1" :value="param.value" :aria-label="param.key"
                @change="commit($event.target as HTMLInputElement, String(param.value), param.set)" @keydown.enter="($event.target as HTMLInputElement).blur()">
            </div>
            <button class="spinner" :aria-label="'Adjust ' + param.key" title="Drag vertically to adjust" @pointerdown="scrub" @click="focusField">
              <ChevronsUpDown v-if="param.key === 'duration' || param.key === 'time position' || param.value" /><Pencil v-else />
            </button>
          </div>
          <div v-else-if="param.toggle" class="control">
            <button class="flag" :aria-label="param.key" :aria-pressed="!!param.value" @click="param.toggle"><span>{{ param.value }}</span><ChevronsUpDown /><Pencil /></button>
          </div>
          <div v-else class="control info" :title="param.key === 'time position' ? 'Position is determined by the step or end of the layer.' : 'Read-only reference setting. Not supported by the Stage motion format.'">
            <code :class="{ marker: typeof param.value === 'number' }">{{ param.value }}</code><Pencil aria-hidden="true" />
          </div>
        </div>
      </details>
    </div>
    <button v-else class="empty-target" @click="emit('design')">Select a layer</button>
  </section>
</template>

<style scoped>
.motion-parameters {
  --ink: #cec1b4; --dim: #b7aba0; --title: #e7d7c8; --faded: #746d67; --quiet: #615c57; --inactive: #2a2928;
  --size: 21px; --mono: 11px/21px 'JetBrains Mono Variable', ui-monospace, monospace;
  display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; font-size: 13px;
  background: var(--panel); color: var(--dim); padding-left: 1px;
}
:root[data-theme=light] .motion-parameters {
  --ink: var(--text); --title: var(--text); --faded: var(--muted); --dim: var(--muted); --quiet: var(--muted); --inactive: var(--field);
}
.motion-parameters header {
  display: flex; height: 34px; flex: none; position: relative; align-items: center; gap: 2px;
  padding-left: 6px; border-bottom: 1px solid var(--line);
}
strong { position: absolute; left: 20%; right: 20%; text-align: center; font-weight: 680; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.motion-parameters header button { background: none }
.scroll { overflow: auto; min-height: 0; scrollbar-width: thin; padding-bottom: 12px }
.scroll[inert] { opacity: .55 }
details { padding: 0 7px 5px 11px }
details + details { border-top: 1px solid var(--line) }
summary { justify-content: space-between; min-height: 32px; font-weight: 680; color: var(--title); padding-right: 4px }
summary svg { width: 12px; height: 12px; stroke-width: 2.4 }
details:not([open]) summary svg { rotate: -90deg }
.row { display: grid; grid-template-columns: min(41%, 110px) minmax(0, 1fr); height: 23px; align-items: center }
.row > span, .add-property { padding-top: 0 }
.row > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.control, .buttons, .frames { display: flex; min-width: 0; gap: 2px }
.buttons { gap: 1px }
.buttons button, .frames button { flex: 1 }
.buttons button:nth-child(odd) { border-radius: 3px 0 0 3px }
.buttons button:nth-child(even) { border-radius: 0 3px 3px 0 }
.frames { flex-wrap: wrap; margin: 2px 0 }
.motion-parameters button, .motion-parameters .row input, code, .curve-field {
  color: var(--ink); background: var(--raised); min-height: 0; height: var(--size); border: 0; border-radius: 3px;
}
.motion-parameters button { font-weight: 450; width: var(--size); min-width: var(--size); padding: 0 }
.motion-parameters button:hover:enabled { background: var(--hover); color: var(--title) }
.motion-parameters button[aria-pressed=true] { color: var(--accent-text) }
.motion-parameters .empty-target { width: auto; margin: 12px }
button svg, .info > svg { width: 13px; height: 13px; stroke-width: 2.2 }
button svg.lucide-diamond { width: 10px; height: 10px; opacity: .8 }
.motion-parameters .row input, code { font: var(--mono); letter-spacing: -.36px; padding: 1px 6px 0; width: 100% }
.motion-parameters .row input:hover { background: var(--hover) }
.number, .curve-field, code { position: relative; min-width: 0; flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.motion-parameters .number input, code.marker { display: block; padding-left: 17px }
.motion-parameters .number.plain input { padding-left: 6px }
.number:not(.plain)::before, .marker::before { content: ''; position: absolute; top: 6px; left: 8px; width: 2px; height: 9px; background: currentColor; opacity: .35; pointer-events: none }
.spinner { touch-action: none; cursor: ns-resize; user-select: none }
.curve-field svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1px }
.curve-field select { position: absolute; inset: 0; min-height: 0; width: 100%; opacity: 0; cursor: pointer }
.curve-field:focus-within { outline: 1px solid var(--accent) }
.add-property { display: block; appearance: none; border: 0; min-height: 23px; width: 100%; background: transparent; color: var(--faded); padding: 0; cursor: pointer }
.add-property:hover { color: var(--ink) }
.add-property option { background: var(--panel) }
.read span { color: var(--faded) }
.faint > span { color: var(--quiet) }
.read code, .info code, .faint:not(:hover,:focus-within) .number input, .faint:not(:hover,:focus-within) button.flag {
  color: var(--faded); background: var(--inactive)
}
.motion-parameters .flag { width: 100%; gap: 0; padding-left: 6px }
.flag span { margin-right: auto }
.info > svg, .flag > svg:last-child { width: 21px; height: 21px; padding: 4px; background: var(--raised); color: var(--ink); border-radius: 3px }
.flag > svg:last-child { margin-left: 8px }
.info code:not(.marker) { font: inherit; line-height: 21px }
@media (pointer:coarse) {
  .motion-parameters { --size: 32px }
  .row { height: 34px }
  .number::before, .marker::before { top: 11px }
}
</style>

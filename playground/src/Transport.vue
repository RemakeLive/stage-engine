<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { t, formatNumber } from './i18n.ts'
import { Brackets, Pause, Play, SkipBack, SkipForward, StepBack, Zap } from '@lucide/vue'
import type { Studio } from './studio.ts'
import { previewDuration } from './position.ts'
const { studio, playing } = defineProps<{ studio: Studio; playing: boolean }>()
const emit = defineEmits<{ restart: []; toggle: [] }>()
const { state, samples, run, playbackRange, projectRevision } = studio
const pendingTime = ref<number>()
const displayedTime = computed(() => pendingTime.value ?? state.value?.time ?? 0)
let activeSeek: { time: number } | undefined
const duration = computed(() => previewDuration(studio.document.value))
const start = ref(0)
const end = ref<number>()
const rangeMenu = ref<HTMLDetailsElement>()
const destination = ref<HTMLInputElement>()
const clock = ref<HTMLButtonElement>()
function seconds(time: number, digits = 1) {
  return formatNumber(time / 1000, { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' s'
}
const clockText = computed(() => seconds(displayedTime.value, 3))
const fieldsId = useId()
const expanded = ref(false)
let returnToClock = false
const endTime = computed(() => Math.min(end.value ?? Infinity, duration.value ?? 0))
// A duration edit can unmount an open menu without a toggle event.
watch(rangeMenu, menu => { expanded.value = !!menu?.open })
watch(projectRevision, () => {
  start.value = 0
  end.value = undefined
  if (rangeMenu.value) rangeMenu.value.open = false
})
watch(endTime, limit => {
  if (start.value >= limit) start.value = 0
})
watch(playbackRange, value => {
  if (!value) return
  start.value = value.start
  end.value = value.end
})

function setPoint(point: 'start' | 'end', value: number, input?: HTMLInputElement) {
  if (Number.isFinite(value) && duration.value) {
    if (point === 'start') start.value = Math.max(0, Math.min(value, endTime.value - 1))
    else end.value = Math.min(duration.value, Math.max(value, start.value + 1))
    if (playbackRange.value) void run('set_playback_range', { start: start.value, end: endTime.value }, projectRevision.value)
  }
  if (input) input.value = String(point === 'start' ? start.value : endTime.value)
}

function toggleRange() {
  void run('set_playback_range', playbackRange.value ? {} : { start: start.value, end: endTime.value }, projectRevision.value)
}

function jumpTo(time: number) {
  void run('pause_and_seek', { time }, projectRevision.value)
}

function editTime() {
  const menu = rangeMenu.value
  if (!menu) return
  resetDestination()
  returnToClock = true
  menu.open = true
  destination.value?.focus()
}

function resetDestination() {
  returnToClock = false
  const input = destination.value
  if (!input) return
  input.value = ''
  // Snapshot the opening position without replacing a value being typed.
  input.placeholder = String(Math.round(displayedTime.value))
}

function goToPlayhead() {
  const time = destination.value?.valueAsNumber
  if (time === undefined || !Number.isFinite(time) || time < 0 || !duration.value || time > duration.value) return
  jumpTo(time)
  closeRange()
}

function stepFrame(direction: -1 | 1) {
  const frame = displayedTime.value * 60 / 1000
  const next = direction === 1 ? Math.floor(frame + 1e-6) + 1 : Math.ceil(frame - 1e-6) - 1
  jumpTo(Math.min(duration.value ?? 0, Math.max(0, next * 1000 / 60)))
}

function closeRange() {
  if (!rangeMenu.value?.open) return
  rangeMenu.value.open = false
  const trigger = returnToClock ? clock.value : rangeMenu.value.querySelector('summary')
  trigger?.focus()
}

// Keep only the latest position while the previous seek settles.
function scrub(event: Event) {
  pendingTime.value = (event.target as HTMLInputElement).valueAsNumber
  if (!activeSeek) flushSeek()
}

// Enqueue the final position on release, before subsequent commands.
async function flushSeek() {
  const time = pendingTime.value
  if (time === undefined || time === activeSeek?.time) return
  const request = { time }
  activeSeek = request
  await run('seek', request)
  if (activeSeek !== request) return
  activeSeek = undefined
  if (pendingTime.value === time) pendingTime.value = undefined
  else flushSeek()
}

const triggers = computed(() => samples.value.map((sample, i) => {
  const repeated = samples.value.some((other, j) => i !== j && sample.signal === other.signal)
  const label = sample.button ?? (repeated ? `${sample.signal} ${i + 1}` : sample.signal)
  return { sample, label, title: JSON.stringify(sample.data) }
}))
</script>
<template>
  <div v-if="state" class="transport" :class="{ timed: state.duration }">
    <button class="icon" :aria-label="t('Desde el principio')" :title="t('Desde el principio')" @click="emit('restart')"><SkipBack /></button>
    <button v-if="state.index >= 0" class="icon" :aria-label="t('Anterior')" :title="t('Anterior')" @click="run('previous')"><StepBack /></button>
    <button class="play" :aria-label="playing ? t('Pausar') : t('Reproducir')" :title="playing ? t('Pausar') : t('Reproducir')" @click="emit('toggle')"><Pause v-if="playing" /><Play v-else /></button>
    <button v-if="state.index >= 0" class="icon" :aria-label="t('Siguiente')" :title="t('Siguiente')" @click="run('next')"><SkipForward /></button>
    <template v-if="state.duration">
      <input type="range" :aria-label="t('Tiempo')" min="0" :max="state.duration" :value="displayedTime" :style="{ '--filled': `${(displayedTime / state.duration) * 100}%` }" @input="scrub" @change="flushSeek">
      <output aria-live="off">
        <button v-if="duration && duration >= 1" ref="clock" class="clock" type="button"
          :aria-label="clockText + ' · ' + t('Ir a un tiempo exacto')" :title="t('Ir a un tiempo exacto')"
          :aria-controls="fieldsId" :aria-expanded="expanded" @click="editTime">{{ clockText }}</button>
        <template v-else>{{ seconds(displayedTime) }}</template>
        / {{ seconds(state.duration) }}
      </output>
    </template>
    <output v-else-if="state.steps">{{ t('Paso {step} de {steps}', { step: state.step, steps: state.steps }) }}</output>
    <div v-if="triggers.length" class="triggers">
      <button v-for="({ sample, label, title }, i) in triggers" :key="i" :aria-label="sample.button ?? t('Enviar {signal}', { signal: label })" :title="title" @click="studio.sendSample(sample.signal, sample.data)"><Zap />{{ label }}</button>
      <output v-if="state.queued">{{ t('{count} en cola', { count: state.queued }) }}</output>
    </div>
    <span v-if="!state.duration" class="grow" />
    <details v-if="duration && duration >= 1" ref="rangeMenu" class="preview-range" @toggle="expanded = !!rangeMenu?.open" @keydown.esc.stop="closeRange">
      <summary @click="resetDestination" :aria-label="t('Tramo de reproducción')" :title="t('Tramo de reproducción')" :class="{ enabled: playbackRange }"><Brackets /></summary>
      <div :id="fieldsId" class="range-fields">
        <form class="jump" @submit.prevent="goToPlayhead">
          <label>{{ t('Cabezal (ms)') }}
            <input ref="destination" type="number" min="0" :max="duration" step="any" required>
          </label>
          <button type="submit">{{ t('Pausar e ir') }}</button>
        </form>
        <!-- The player clock rerenders this component while a draft is focused. Only patch each input when its bounds or committed value change. -->
        <label>{{ t('Inicio (ms)') }} <input v-memo="[projectRevision, start, endTime]" type="number" min="0" :max="endTime - 1" :value="start" @change="setPoint('start', ($event.target as HTMLInputElement).valueAsNumber, $event.target as HTMLInputElement)"></label>
        <button type="button" @click="setPoint('start', Math.floor(displayedTime))">{{ t('Inicio en el cabezal') }}</button>
        <label>{{ t('Fin (ms)') }} <input v-memo="[projectRevision, start, endTime, duration]" type="number" :min="start + 1" :max="duration" :value="endTime" @change="setPoint('end', ($event.target as HTMLInputElement).valueAsNumber, $event.target as HTMLInputElement)"></label>
        <button type="button" @click="setPoint('end', Math.ceil(displayedTime))">{{ t('Fin en el cabezal') }}</button>
        <button type="button" class="range-toggle" :aria-pressed="Boolean(playbackRange)" @click="toggleRange">{{ t('Repetir tramo') }}</button>
        <button type="button" @click="stepFrame(-1)">{{ t('Fotograma anterior') }}</button>
        <button type="button" @click="stepFrame(1)">{{ t('Fotograma siguiente') }}</button>
      </div>
    </details>
    <select :aria-label="t('Velocidad')" :title="t('Velocidad')" :value="state.rate" @change="run('set_rate', { rate: Number(($event.target as HTMLSelectElement).value) })"><option v-for="rate in [...new Set([0.25, 0.5, 1, 1.5, 2, state.rate])].sort((a, b) => a - b)" :key="rate" :value="rate">{{ rate }}×</option></select>
  </div>
</template>

<style scoped>
.transport { position: relative }
.clock {
  padding: 0 2px;
  min-height: 22px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}
.preview-range { flex: none }
.preview-range summary { justify-content: center; width: 30px; border-radius: 5px; color: var(--muted) }
.preview-range summary svg { width: 16px; height: 16px }
.preview-range summary:is(:hover, .enabled) { color: var(--accent-text); background: var(--raised) }
.range-fields {
  position: absolute;
  bottom: calc(100% + 4px);
  right: 6px;
  z-index: 10;
  min-width: max-content;
  max-height: min(46dvh, 340px);
  overflow: auto;
  display: grid;
  grid-template-columns: max-content max-content;
  align-items: end;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: 0 4px 14px #0005;
}
.jump { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: end }
.range-fields label { display: grid; gap: 4px }
.range-fields input { width: 12ch; margin: 0 }
.range-toggle { grid-column: 1 / -1 }
.range-toggle[aria-pressed=true] { color: var(--accent-text); background: var(--raised) }
</style>

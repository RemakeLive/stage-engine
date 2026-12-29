<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from './i18n.ts'
import { Pause, Play, Repeat2, RotateCcw, SkipBack, SkipForward, X, Zap } from '@lucide/vue'
import { isTimeline } from './position.ts'
import type { Studio } from './studio.ts'
const { studio, playing } = defineProps<{ studio: Studio; playing: boolean }>()
const emit = defineEmits<{ restart: []; toggle: [] }>()
const { state, samples, run } = studio
const pendingTime = ref<number>()
const displayedTime = computed(() => pendingTime.value ?? state.value?.time ?? 0)
let activeSeek: { time: number } | undefined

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

const milliseconds = computed(() => Math.round(displayedTime.value))
const draft = ref<string>()
const duration = computed(() => state.value?.duration ?? 0)
const start = ref(0)
const end = ref<number>()
const limit = computed(() => end.value ?? duration.value)
const loop = ref(false)
const interval = computed(() => `${start.value} – ${limit.value} ms`)
// Only a finite sequence (or a looping scene) can seek reliably after the
// last frame. One-shot signal scenes are removed on completion.
const sequence = computed(() => isTimeline(studio.document.value))
const scene = computed(() => sequence.value ? undefined : state.value?.scene)
const loopable = computed(() => sequence.value || studio.document.value.scenes.some(row => row.id === scene.value && row.loop))

function resetInterval() {
  start.value = 0
  end.value = undefined
  loop.value = false
}
watch([studio.projectRevision, duration, scene], () => {
  resetInterval()
  draft.value = undefined
  pendingTime.value = undefined
})

// Preview-only transport. Keep marks out of project saves, exports and undo.
let returning = false
watch([() => loop.value && state.value, start, limit], ([current]) => {
  if (!current || !current.playing || !loopable.value || returning || studio.loading.value || pendingTime.value !== undefined) return
  if (!current.ended && current.time >= start.value && current.time < limit.value) return
  returning = true
  run('seek', { time: start.value }).then(ok => {
    returning = false
    if (!ok) loop.value = false
  })
})

function setTime(input: HTMLInputElement) {
  const time = input.valueAsNumber
  draft.value = undefined
  if (!Number.isFinite(time)) {
    input.value = String(milliseconds.value)
    return
  }
  pendingTime.value = Math.round(Math.max(0, Math.min(time, duration.value)))
  input.value = String(pendingTime.value)
  flushSeek()
}
function cancelTime(input: HTMLInputElement) {
  draft.value = undefined
  input.value = String(milliseconds.value)
  input.blur()
}

const triggers = computed(() => samples.value.map((sample, i) => {
  const repeated = samples.value.some((other, j) => i !== j && sample.signal === other.signal)
  const label = sample.button ?? (repeated ? `${sample.signal} ${i + 1}` : sample.signal)
  return { sample, label, title: JSON.stringify(sample.data) }
}))
async function send(sample: { signal: string; data: unknown; button?: string }) {
  await run('play')
  await run('send_signal', { name: sample.signal, data: sample.data })
}
const seconds = (time: number) => `${(time / 1000).toFixed(1)} s`
</script>
<template>
  <div v-if="state" class="transport" :class="{ timed: state.duration }">
    <div class="controls">
      <button v-if="state.index >= 0" :aria-label="t('Anterior')" :title="t('Anterior')" @click="run('previous')"><SkipBack /></button>
      <button :aria-label="playing ? t('Pausar') : t('Reproducir')" :title="playing ? t('Pausar') : t('Reproducir')" @click="emit('toggle')"><Pause v-if="playing" /><Play v-else /></button>
      <button :aria-label="t('Desde el principio')" :title="t('Desde el principio')" @click="emit('restart')"><RotateCcw /></button>
      <button v-if="state.index >= 0" :aria-label="t('Siguiente')" :title="t('Siguiente')" @click="run('next')"><SkipForward /></button>
    </div>
    <template v-if="state.duration">
      <div class="clock" :title="`${seconds(displayedTime)} / ${seconds(state.duration)}`">
        <input type="number" min="0" :max="duration" :value="draft ?? milliseconds" :aria-label="t('Posición en milisegundos')"
          @input="draft = ($event.target as HTMLInputElement).value" @focus="($event.target as HTMLInputElement).select()"
          @change="setTime($event.target as HTMLInputElement)" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          @keydown.esc.stop.prevent="cancelTime($event.target as HTMLInputElement)">
        <small>ms</small>
        <input type="range" :aria-label="t('Tiempo')" min="0" :max="duration" :value="displayedTime" :style="{ '--filled': `${(displayedTime / duration) * 100}%` }" @input="scrub" @change="flushSeek" aria-describedby="transport-time">
        <output id="transport-time" aria-live="off">{{ seconds(displayedTime) }} / {{ seconds(duration) }}</output>
      </div>
      <div v-if="loopable" class="controls marks">
        <button :aria-label="t('Repetir intervalo')" :title="`${t('Repetir intervalo')} · ${interval}`" :aria-pressed="loop" @click="loop = !loop"><Repeat2 /></button>
        <button :title="`${t('Marcar inicio')} · ${start} ms`" :aria-label="t('Marcar inicio')" :class="{ marked: start }" :disabled="milliseconds >= limit" @click="start = milliseconds">[<small v-if="start">{{ start }}</small></button>
        <button :title="`${t('Marcar fin')} · ${limit} ms`" :aria-label="t('Marcar fin')" :class="{ marked: end }" :disabled="milliseconds <= start" @click="end = Math.min(milliseconds, duration)"><small v-if="end">{{ end }}</small>]</button>
        <button v-if="start || end" :aria-label="t('Borrar intervalo')" :title="t('Borrar intervalo')" @click="resetInterval"><X /></button>
      </div>
    </template>
    <output v-else-if="state.steps">{{ t('Paso {step} de {steps}', { step: state.step, steps: state.steps }) }}</output>
    <div v-if="triggers.length" class="triggers">
      <button v-for="({ sample, label, title }, i) in triggers" :key="i" :aria-label="sample.button ?? t('Enviar {signal}', { signal: label })" :title="title" @click="send(sample)"><Zap />{{ label }}</button>
      <output v-if="state.queued">{{ t('{count} en cola', { count: state.queued }) }}</output>
    </div>
    <select :aria-label="t('Velocidad')" :title="t('Velocidad')" :value="state.rate" @change="run('set_rate', { rate: Number(($event.target as HTMLSelectElement).value) })"><option v-for="rate in [...new Set([0.25, 0.5, 1, 1.5, 2, state.rate])].sort((a, b) => a - b)" :key="rate" :value="rate">{{ rate }}×</option></select>
  </div>
</template>

<style scoped>
.transport, .transport.timed {
  min-height: 34px; padding: 3px 5px; gap: 4px; justify-content: center; flex-wrap: wrap;
  font-size: 12px; font-variant-numeric: tabular-nums;
}
.controls, .clock { display: inline-flex; align-items: stretch; flex: none; height: 26px; border-radius: 4px; gap: 1px }
.controls button, .transport select, .triggers button {
  min-height: 26px; padding: 0 8px; color: var(--text); background: var(--raised); border-radius: 3px;
}
.controls button { min-width: 28px; gap: 3px; border-radius: 1px }
.controls button:first-child { border-radius: 4px 1px 1px 4px }
.controls button:last-child { border-radius: 1px 4px 4px 1px }
.controls svg, .triggers button svg { width: 14px; height: 14px }
.controls button[aria-pressed=true] { color: #ffb22e; background: color-mix(in srgb, #ffb22e 18%, var(--panel)) }
.controls button:hover:enabled, .triggers button:hover:enabled, .transport select:hover { background: var(--hover) }
.marks button { font: 600 14px 'JetBrains Mono Variable', monospace }
.marks button.marked, .marks button small { color: var(--accent-text) }
.clock {
  position: relative; align-items: center; padding: 0 7px 3px 4px; gap: 5px;
  background: color-mix(in srgb, var(--accent) 12%, var(--panel)); color: var(--accent-text);
}
.clock input[type=number] {
  border: none; color: inherit; background: none; margin: 0; padding: 0; min-height: 0; height: 20px;
  font: 600 12px 'JetBrains Mono Variable', monospace; width: 7ch; text-align: right;
}
.clock small { font-size: 10px; color: inherit }
.clock input[type=range] { position: absolute; inset: auto 0 -2px; margin: 0; width: 100%; min-width: 0; height: 8px; background-size: 100% 2px }
.clock input[type=range]::-webkit-slider-thumb { width: 3px; height: 6px; border-radius: 1px }
.clock input[type=range]::-moz-range-thumb { width: 3px; height: 6px; border-radius: 1px }
.clock output { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
.transport > select { margin: 0; padding-inline: 5px }
.triggers { min-width: 0; padding: 0; margin: 0; gap: 2px }
@container (max-width: 480px) {
  .controls button { min-width: 24px; padding-inline: 4px }
  .marks button small { display: none }
  .transport > select { max-width: 56px; padding-inline: 2px }
}
@container (max-width: 360px) {
  .transport, .transport.timed { gap: 2px; padding-inline: 2px }
  .clock { gap: 2px; padding-inline: 3px }
  .clock input[type=number] { width: 6ch }
}
</style>

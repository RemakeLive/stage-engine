<script setup lang="ts">
import { computed, ref } from 'vue'
import { t } from './i18n.ts'
import { Pause, Play, SkipBack, SkipForward, StepBack, Zap } from '@lucide/vue'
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
    <button class="icon" :aria-label="t('Desde el principio')" :title="t('Desde el principio')" @click="emit('restart')"><SkipBack /></button>
    <button v-if="state.index >= 0" class="icon" :aria-label="t('Anterior')" :title="t('Anterior')" @click="run('previous')"><StepBack /></button>
    <button class="play" :aria-label="playing ? t('Pausar') : t('Reproducir')" :title="playing ? t('Pausar') : t('Reproducir')" @click="emit('toggle')"><Pause v-if="playing" /><Play v-else /></button>
    <button v-if="state.index >= 0" class="icon" :aria-label="t('Siguiente')" :title="t('Siguiente')" @click="run('next')"><SkipForward /></button>
    <template v-if="state.duration">
      <input type="range" :aria-label="t('Tiempo')" min="0" :max="state.duration" :value="displayedTime" :style="{ '--filled': `${(displayedTime / state.duration) * 100}%` }" @input="scrub" @change="flushSeek">
      <output>{{ seconds(displayedTime) }} / {{ seconds(state.duration) }}</output>
    </template>
    <output v-else-if="state.steps">{{ t('Paso {step} de {steps}', { step: state.step, steps: state.steps }) }}</output>
    <div v-if="triggers.length" class="triggers">
      <button v-for="({ sample, label, title }, i) in triggers" :key="i" :aria-label="sample.button ?? t('Enviar {signal}', { signal: label })" :title="title" @click="send(sample)"><Zap />{{ label }}</button>
      <output v-if="state.queued">{{ t('{count} en cola', { count: state.queued }) }}</output>
    </div>
    <span v-if="!state.duration" class="grow" />
    <select :aria-label="t('Velocidad')" :title="t('Velocidad')" :value="state.rate" @change="run('set_rate', { rate: Number(($event.target as HTMLSelectElement).value) })"><option v-for="rate in [...new Set([0.25, 0.5, 1, 1.5, 2, state.rate])].sort((a, b) => a - b)" :key="rate" :value="rate">{{ rate }}×</option></select>
  </div>
</template>

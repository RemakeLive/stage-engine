<script setup lang="ts">
import { t } from './i18n.ts'
import { Pause, Play, SkipBack, SkipForward, StepBack, Zap } from '@lucide/vue'
import type { Studio } from './studio.ts'
const { studio, playing } = defineProps<{ studio: Studio; playing: boolean }>()
const emit = defineEmits<{ restart: []; toggle: [] }>()
const { state, samples, run } = studio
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
      <input type="range" :aria-label="t('Tiempo')" min="0" :max="state.duration" :value="state.time" :style="{ '--filled': `${(state.time / state.duration) * 100}%` }" @input="run('seek', { time: Number(($event.target as HTMLInputElement).value) })">
      <output>{{ seconds(state.time) }} / {{ seconds(state.duration) }}</output>
    </template>
    <output v-else-if="state.steps">{{ t('Paso {step} de {steps}', { step: state.step, steps: state.steps }) }}</output>
    <div v-if="samples.length" class="triggers"><button v-for="(sample, i) in samples" :key="i" :aria-label="sample.button ?? t('Enviar {signal}', { signal: sample.signal + (samples.filter(item => item.signal === sample.signal).length > 1 ? ` ${i + 1}` : '') })" :title="JSON.stringify(sample.data)" @click="send(sample)"><Zap />{{ sample.button ?? sample.signal }}</button><output v-if="state.queued">{{ t('{count} en cola', { count: state.queued }) }}</output></div>
    <span v-if="!state.duration" class="grow" />
    <select :aria-label="t('Velocidad')" :title="t('Velocidad')" :value="state.rate" @change="run('set_rate', { rate: Number(($event.target as HTMLSelectElement).value) })"><option v-for="rate in [...new Set([0.25, 0.5, 1, 1.5, 2, state.rate])].sort((a, b) => a - b)" :key="rate" :value="rate">{{ rate }}×</option></select>
  </div>
</template>

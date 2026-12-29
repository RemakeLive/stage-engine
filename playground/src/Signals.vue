<script setup lang="ts">
import { t } from './i18n.ts'
import { Send, Zap } from '@lucide/vue'
import { ref } from 'vue'
import { fromText } from './json.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const { samples, state, run } = studio
const signal = ref('')
const data = ref('{\n  "name": "Luna"\n}')

function edit({ signal: name, data: value }: { signal: string; data: unknown }) {
  signal.value = name
  data.value = JSON.stringify(value, null, 2)
}
function send() {
  // Enqueue both commands together so a project switch cannot split a submission.
  run('send_signal', { name: signal.value, data: fromText(data.value || '{}') })
  run('play')
}
</script>

<template>
  <div class="signals">
    <form @submit.prevent="send">
      <input v-model="signal" required :aria-label="t('Nombre de la señal')" :placeholder="t('Nombre de la señal')">
      <textarea v-model="data" :aria-label="t('Datos de la señal')" spellcheck="false" />
      <div class="buttons text"><button class="primary"><Send />{{ t('Enviar') }}</button><button type="button" @click="run('hide_scene')">{{ t('Cerrar todo') }}</button><output v-if="state?.queued">{{ t('{count} en cola', { count: state.queued }) }}</output></div>
    </form>
    <div class="samples">
      <p v-if="!samples.length" class="hint">{{ t('Una señal abre las escenas que la esperan. Las que envíes aparecerán aquí para repetirlas.') }}</p>
      <button v-for="(sample, i) in samples" :key="i" @click="edit(sample)"><b><Zap />{{ sample.signal }}</b><code>{{ JSON.stringify(sample.data) }}</code></button>
    </div>
  </div>
</template>

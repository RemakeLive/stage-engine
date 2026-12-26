<script setup lang="ts">
import { t } from '../i18n.ts'
import { computed, ref, watch } from 'vue'
import { analyze } from './assets.ts'
import { sampleAudio, type AudioClip } from '../../../src/index.ts'
const { clip, time } = defineProps<{ clip: AudioClip; time: number }>()
const path = ref('')
const duration = ref(0)
const progress = computed(() => sampleAudio(clip, time, duration.value)?.position ?? -1)
watch(() => clip.src, async value => {
  path.value = ''
  if (!value.startsWith('data:')) return
  try {
    const shape = await analyze(value)
    if (value === clip.src) { path.value = shape.path; duration.value = shape.duration }
  } catch { /* The player reports decoding errors. */ }
}, { immediate: true })
</script>
<template>
  <svg v-if="path" class="waveform" viewBox="0 0 320 50" preserveAspectRatio="none" aria-hidden="true">
    <path :d="path" stroke="currentColor" stroke-width="1.3" />
    <path v-if="progress >= 0 && progress < duration" :d="`M${progress / duration * 320} 0v50`" stroke="var(--text)" stroke-width="2" />
  </svg>
  <small v-else>{{ clip.src.startsWith('https:') ? t('URL externa') : t('Audio') }}</small>
</template>
<style scoped>
.waveform { width:100%; height:38px; color:var(--accent-text); background:color-mix(in srgb,currentColor 8%,transparent);border-radius:6px }
</style>

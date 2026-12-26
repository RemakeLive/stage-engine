<script setup lang="ts">
import { computed } from 'vue'
import { useLayer } from '@remakelive/stage-engine/component'
const props = defineProps<{ title: string; seconds: number; accent: string; ink: string; paper: string }>()
const layer = useLayer()
const left = computed(() => Math.max(0, props.seconds - layer.time / 1000))
const digits = computed(() => {
  const whole = Math.ceil(left.value)
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
})
</script>
<template>
  <article class="flex flex-col items-center justify-center h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <h2 data-motion="title">{{ title }}</h2>
    <time data-motion="digits"><span v-for="(digit, i) in digits" :key="i">{{ digit }}</span></time>
    <div class="ticks"><i v-for="n in 60" :key="n" :class="{ on: (left % 60) >= n - .5 || (left > 0 && left % 60 === 0) }" /></div>
  </article>
</template>
<style scoped>
article { font-family: Archivo, system-ui, sans-serif; color: var(--ink); background: var(--paper) }
h2 { margin: 0; font-size: 52px; font-weight: 700 }
time { display: flex; font-size: 330px; line-height: .98; font-weight: 900; font-stretch: 78%; letter-spacing: -.02em }
span { width: .56em; text-align: center } span:nth-child(3) { width: .28em; color: var(--accent) }
.ticks { display: flex; gap: 7px; margin-top: 18px }
i { width: 8px; height: 40px; background: color-mix(in srgb, var(--ink) 18%, var(--paper)) } .on { background: var(--accent) }
</style>

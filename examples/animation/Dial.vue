<script setup lang="ts">
import { ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
defineProps<{ ink: string; accent: string }>()
const turn = ref(0)
onFrame(time => { turn.value = Math.sin(time / 900) * 38 })
const ticks = Array.from({ length: 61 }, (_, i) => i * 3 - 90)
</script>
<template>
  <svg viewBox="-500 -500 1000 1000" class="w-full h-full">
    <circle v-for="r in [470, 350, 230]" :key="r" data-motion="ring" :r="r" fill="none" :stroke="ink" stroke-width="9" />
    <g v-for="(angle, i) in ticks" :key="angle" :transform="`rotate(${angle})`"><path data-motion="tick" :d="i % 5 ? 'M0 -442V-412' : 'M0 -442V-376'" :stroke="ink" stroke-width="7" /></g>
    <g :transform="`rotate(${turn})`"><path data-motion="needle" d="M0 70V-440" :stroke="accent" stroke-width="20" /></g>
    <circle data-motion="hub" r="52" :fill="accent" />
  </svg>
</template>

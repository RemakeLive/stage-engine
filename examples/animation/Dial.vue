<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
defineProps<{ ink: string; accent: string; paper: string }>()
// Only the needle changes on every frame. Keep the printed dial static.
const needle = useTemplateRef<SVGGElement>('needle')
onFrame(time => { needle.value?.setAttribute('transform', `rotate(${Math.sin(time / 660) * 32 - 18})`) })
const ticks = Array.from({ length: 120 }, (_, i) => i * 3)
const grooves = Array.from({ length: 13 }, (_, i) => 180 + i * 17)
</script>
<template>
  <svg viewBox="-675 -675 1350 1350" class="w-full h-full">
    <circle r="675" :fill="accent" />
    <circle data-motion="ring" r="605" fill="none" :stroke="ink" stroke-width="110" />
    <circle data-motion="ring" r="435" fill="none" :stroke="ink" stroke-width="82" />
    <g v-for="(angle, i) in ticks" :key="angle" :transform="`rotate(${angle})`">
      <path data-motion="tick" :d="i % 5 ? 'M0 -646V-620' : 'M0 -646V-570'" :stroke="paper" :stroke-width="i % 5 ? 5 : 10" />
    </g>
    <path v-for="r in grooves" :key="r" data-motion="ring" :d="`M0 -${r}A${r} ${r} 0 1 1 -.1 -${r}`" fill="none" :stroke="ink" stroke-width="6" />
    <g ref="needle"><path data-motion="needle" style="transform-box: fill-box; transform-origin: center bottom" d="M0 0V-645" :stroke="paper" stroke-width="20" /></g>
    <g data-motion="hub" style="transform-box: fill-box; transform-origin: center">
      <circle r="144" :fill="ink" />
      <path d="M0 -40A40 40 0 1 1 -.1 -40" :fill="paper" />
    </g>
  </svg>
</template>

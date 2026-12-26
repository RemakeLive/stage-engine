<script setup lang="ts">
import { useLayer } from '@remakelive/stage-engine/component'
const props = defineProps<{ bpm: number; color: string }>()
const layer = useLayer()
function height(n: number) {
  const beat = layer.time * props.bpm / 60000
  const wave = Math.sin(n * .19 - beat * 1.57) * Math.cos(n * .42 + beat * .3)
  return `${8 + 90 * Math.abs(wave) * (.48 + .52 * Math.exp(-5 * (beat % 1)))}%`
}
</script>
<template>
  <div class="pulse" :style="{ color }"><i v-for="n in 64" :key="n" :style="{ height: height(n) }" /></div>
</template>
<style scoped>
.pulse { display:flex;align-items:center;gap:.65%;width:100%;height:100% } i { flex:1;background:currentColor;border-radius:100px }
</style>

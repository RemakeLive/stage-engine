<script setup lang="ts">
import { ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
defineProps<{ name: string; gift: string; count: number; accent: string; ink: string; paper: string }>()
const turn = ref(0)
onFrame(time => { turn.value = time / 60 })
const points = Array.from({ length: 32 }, (_, i) => {
  const radius = i % 2 ? 41 : 50
  const angle = (i / 32) * Math.PI * 2
  return `${(50 + Math.cos(angle) * radius).toFixed(2)},${(50 + Math.sin(angle) * radius).toFixed(2)}`
}).join(' ')
</script>
<template>
  <article class="flex items-center h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <div class="copy" data-motion="panel">
      <h2 data-motion="line">{{ gift }}</h2>
      <p data-motion="line">de {{ name }}</p>
    </div>
    <div class="burst" data-motion="burst">
      <svg viewBox="0 0 100 100" :style="{ transform: `rotate(${turn}deg)` }"><polygon :points="points" /></svg>
      <b data-motion="count">×{{ count }}</b>
    </div>
  </article>
</template>
<style scoped>
article { position: relative; font-family: Archivo, system-ui, sans-serif }
.burst { position: absolute; left: 0; width: 270px; height: 270px; display: grid; place-items: center }
svg { position: absolute; inset: 0; fill: var(--accent) }
b { position: relative; font-size: 104px; line-height: 1; font-weight: 900; font-stretch: 76%; letter-spacing: -.03em; color: var(--paper); rotate: -8deg }
.copy { width: 100%; margin-left: 130px; padding: 30px 48px 34px 176px; background: var(--ink); color: var(--paper) }
h2, p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
h2 { font-size: 66px; line-height: 1.12; font-weight: 800; font-stretch: 110%; letter-spacing: -.02em }
p { font-size: 34px; font-weight: 500 }
</style>

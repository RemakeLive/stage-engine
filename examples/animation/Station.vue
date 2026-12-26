<script setup lang="ts">
defineProps<{ lines: string[]; ink: string; accent: string; size: number; frequency: number }>()
</script>
<template>
  <section :style="{ color: ink }">
    <header>
      <svg width="133" height="65" viewBox="0 0 133 65" :fill="accent">
        <rect v-for="i in 7" :key="i" data-motion="bar" :x="(i - 1) * 20" :y="Math.abs(i - 4) * 8" width="12" :height="65 - Math.abs(i - 4) * 16" />
      </svg>
      RADIO FM
    </header>
    <h1 :style="{ fontSize: `${size}px` }">
      <span v-for="(line, i) in lines" :key="i" data-motion="line">{{ line }}</span>
    </h1>
    <footer>{{ frequency }} MHz</footer>
  </section>
</template>
<style scoped>
section { position: relative; height: 100%; font-family: Archivo, system-ui, sans-serif }
header, footer { position: absolute; left: 18px; display: flex; align-items: center; gap: 32px; font-size: 41px; font-weight: 740; line-height: 1; letter-spacing: .05em }
header { top: 82px }
footer { bottom: 82px }
footer::after { content: ''; width: 132px; height: 5px; background: currentColor }
h1 { position: absolute; top: 243px; margin: 0; font-weight: 900; font-stretch: 79%; line-height: .83; letter-spacing: -.047em }
span { display: block; width: max-content }
rect { transform-box: fill-box; transform-origin: center }
</style>

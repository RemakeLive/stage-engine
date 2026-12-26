<script setup lang="ts">
defineProps<{ number: string; title: string; subtitle: string; line: string; ink: string }>()
</script>
<template>
  <main :style="{ '--line': line, color: ink }">
    <svg viewBox="0 0 1920 1080"><path data-motion="route" d="M-40 820H760Q900 820 900 680V400Q900 250 1050 250H1960" fill="none" :stroke="line" stroke-width="56" /></svg>
    <b class="stop" data-motion="stop">{{ number }}</b>
    <h1 data-motion="title">{{ title }}</h1>
    <p data-motion="subtitle">{{ subtitle }}</p>
  </main>
</template>
<style scoped>
main { position: relative; height: 100%; font-family: Archivo, system-ui, sans-serif }
svg { position: absolute; inset: 0 }
.stop { position: absolute; left: 1290px; top: 80px; display: grid; place-items: center; width: 340px; height: 340px; border: 48px solid var(--line); border-radius: 50%; background: #fff; font-size: 230px; line-height: 1; font-weight: 900 }
h1 { position: absolute; left: 110px; top: 130px; width: 780px; margin: 0; font-size: 150px; line-height: .95; font-weight: 850; font-stretch: 104%; letter-spacing: -.045em }
p { position: absolute; left: 1030px; top: 590px; width: 760px; margin: 0; font-size: 54px; line-height: 1.25; font-weight: 500 }
</style>

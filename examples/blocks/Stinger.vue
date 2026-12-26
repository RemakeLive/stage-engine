<script setup lang="ts">
defineProps<{ text: string; detail: string; accent: string; ink: string; paper: string }>()
</script>
<template>
  <div class="stinger" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <i v-for="n in 6" :key="n" data-motion="band" :style="{ left: `${(n - 1) * 16.66 - 5}%`, background: n % 2 ? 'var(--accent)' : 'var(--ink)' }" />
    <h1 :style="{ fontSize: `${Math.min(56, 168 / text.length)}cqw` }"><span v-for="(letter, i) in text" :key="i" data-motion="letter">{{ letter }}</span></h1>
    <p data-motion="detail">{{ detail }}</p>
  </div>
</template>
<style scoped>
.stinger { position: relative; overflow: hidden; width: 100%; height: 100%; font-family: Archivo, system-ui, sans-serif; color: var(--paper); container-type: size }
i { position: absolute; top: -10%; width: 27%; height: 120%; }
h1 { position: absolute; inset: 0 0 10%; display: flex; align-items: center; justify-content: center; margin: 0; line-height: 1; font-weight: 900; font-stretch: 68%; letter-spacing: -.03em }
span { display: block; white-space: pre }
p { position: absolute; left: 0; right: 0; bottom: 5%; margin: 0; text-align: center; font-size: 60px; font-weight: 700 }
</style>

<script setup lang="ts">
defineProps<{ name: string; role: string; accent: string; ink: string; paper: string }>()
</script>
<template>
  <article class="flex flex-col items-start justify-end h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <h2 data-motion="name"><span data-motion="text">{{ name }}</span></h2>
    <p data-motion="role"><span data-motion="text">{{ role }}</span></p>
  </article>
</template>
<style scoped>
article { font-family: Archivo, system-ui, sans-serif }
h2, p { margin: 0; overflow: hidden; white-space: nowrap }
span { display: block }
h2 { padding: 14px 44px 18px 36px; background: var(--paper); color: var(--ink); font-size: 92px; line-height: 1.05; font-weight: 800; font-stretch: 108%; letter-spacing: -.03em }
p { margin-left: 36px; padding: 12px 32px 14px; background: var(--accent); color: var(--paper); font-size: 38px; font-weight: 600 }
</style>

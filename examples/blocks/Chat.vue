<script setup lang="ts">
defineProps<{ name: string; text: string; accent: string; ink: string; paper: string }>()
</script>
<template>
  <article class="flex flex-col items-start" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <b data-motion="name">{{ name }}</b>
    <p data-motion="bubble"><span v-for="(word, i) in text.split(' ')" :key="i" data-motion="word">{{ word }}&nbsp;</span></p>
  </article>
</template>
<style scoped>
article { font-family: Archivo, system-ui, sans-serif; max-width: 100% }
b { position: relative; z-index: 1; margin: 0 0 -14px 28px; padding: 6px 22px 8px; background: var(--accent); color: var(--paper); font-size: 32px; font-weight: 700 }
p { margin: 0; padding: 38px 44px 40px; max-width: 100%; border-radius: 6px 44px 44px 44px; background: var(--paper); color: var(--ink); font-size: 44px; line-height: 1.25; font-weight: 500; overflow-wrap: anywhere }
span { display: inline-block }
</style>

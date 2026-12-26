<script setup lang="ts">
defineProps<{ lines: string[]; ink: string; size: number }>()
</script>
<template>
  <h1 :style="{ color: ink, fontSize: `${size}px` }">
    <span v-for="(line, i) in lines" :key="i"><b data-motion="line">{{ line }}</b></span>
  </h1>
</template>
<style scoped>
h1 { margin: 0; font-family: Archivo, system-ui, sans-serif; font-weight: 900; font-stretch: 112%; line-height: .94; letter-spacing: -.045em }
span { display: block; overflow: hidden; padding: 0 .06em .12em 0; margin-bottom: -.1em }
b { display: block; width: max-content; font-weight: inherit }
</style>

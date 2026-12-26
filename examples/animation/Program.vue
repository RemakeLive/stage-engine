<script setup lang="ts">
defineProps<{ rows: string[][]; ink: string; accent: string }>()
</script>
<template>
  <section class="flex flex-col justify-center h-full" :style="{ color: ink }">
    <div v-for="row in rows" :key="row[0]" class="flex items-baseline"><time :style="{ color: accent }"><b data-motion="hour">{{ row[0] }}</b></time><h2><b data-motion="show">{{ row[1] }}</b></h2></div>
  </section>
</template>
<style scoped>
section { padding: 0 110px; gap: 34px; font-family: Archivo, system-ui, sans-serif }
div { gap: 70px }
time, h2 { margin: 0; overflow: hidden; line-height: 1.02; padding-bottom: 14px; font-weight: 900; letter-spacing: -.03em }
time { width: 560px; font-size: 250px; font-stretch: 66%; font-variant-numeric: tabular-nums }
h2 { font-size: 104px; font-stretch: 104% }
b { display: block; font-weight: inherit }
</style>

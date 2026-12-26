<script setup lang="ts">
import { computed } from 'vue'
import { useLayer } from '@remakelive/stage-engine/component'
const props = defineProps<{ home: string; away: string; points: number[]; minute: number; accent: string; ink: string; paper: string }>()
const layer = useLayer()
const clock = computed(() => {
  const seconds = props.minute * 60 + Math.floor(layer.time / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
})
</script>
<template>
  <article class="flex items-stretch h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <time>{{ clock }}</time>
    <b>{{ home }}</b><strong :key="`h${points[0]}`">{{ points[0] }}</strong><strong :key="`a${points[1]}`">{{ points[1] }}</strong><b>{{ away }}</b>
  </article>
</template>
<style scoped>
article { width: max-content; font-family: Archivo, system-ui, sans-serif; font-size: 44px; font-weight: 800; color: var(--paper); background: var(--ink) }
article > * { display: grid; place-items: center; padding: 0 26px }
time { min-width: 146px; font-size: 32px; font-weight: 600; font-variant-numeric: tabular-nums; background: var(--accent) }
b { font-stretch: 116% }
strong { padding: 0 22px; min-width: 76px; font-size: 52px; font-weight: 900; font-variant-numeric: tabular-nums; background: var(--paper); color: var(--ink) }
strong + strong { box-shadow: inset 2px 0 var(--ink) }
</style>

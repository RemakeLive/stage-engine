<script setup lang="ts">
import { computed } from 'vue'
import { useLayer } from '@remakelive/stage-engine/component'
const props = defineProps<{ label: string; items: string[]; accent: string; ink: string; paper: string }>()
const layer = useLayer()
const period = computed(() => props.items.join('').length * 190 + 6000)
const row = computed(() => [...props.items, ...props.items, ...props.items])
</script>
<template>
  <div class="flex items-stretch h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <b>{{ label }}</b>
    <div class="flex-1 overflow-hidden"><p :style="{ transform: `translateX(${((layer.time / period) % 1) * -33.3333}%)` }"><span v-for="(item, i) in row" :key="i">{{ item }}</span></p></div>
  </div>
</template>
<style scoped>
div { font-family: Archivo, system-ui, sans-serif; background: var(--ink); color: var(--paper) }
b { display: grid; place-items: center; flex: none; padding: 0 36px; background: var(--accent); font-size: 34px; font-weight: 800 }
p { display: flex; align-items: center; width: max-content; height: 100%; margin: 0; font-size: 34px; font-weight: 500; white-space: nowrap }
span { padding: 0 44px } span::before { content: ''; display: inline-block; width: 12px; height: 12px; margin-right: 26px; vertical-align: middle; background: var(--accent) }
</style>

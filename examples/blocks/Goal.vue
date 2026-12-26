<script setup lang="ts">
import { computed } from 'vue'
import { useLayer } from '@remakelive/stage-engine/component'
const props = defineProps<{ label: string; value: number; goal: number; accent: string; ink: string; paper: string }>()
const layer = useLayer()
const grown = computed(() => 1 - (1 - Math.min(1, Math.max(0, (layer.time - 400) / 1400))) ** 4)
const shown = computed(() => Math.round(props.value * grown.value).toLocaleString('es'))
const share = computed(() => Math.min(1, (props.value / props.goal) * grown.value))
</script>
<template>
  <article class="flex flex-col justify-center h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <div class="flex items-baseline justify-between"><b>{{ label }}</b><span><strong>{{ shown }}</strong> de {{ goal.toLocaleString('es') }}</span></div>
    <div class="bar"><i :style="{ width: `${share * 100}%` }" /></div>
  </article>
</template>
<style scoped>
article { padding: 0 32px; font-family: Archivo, system-ui, sans-serif; background: var(--ink); color: var(--paper); font-size: 28px; font-weight: 500; white-space: nowrap }
strong { font-size: 44px; font-weight: 800; font-variant-numeric: tabular-nums }
.bar { height: 20px; margin-top: 12px; background: color-mix(in srgb, var(--paper) 22%, var(--ink)) }
i { display: block; height: 100%; background: var(--accent) }
</style>

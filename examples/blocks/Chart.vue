<script setup lang="ts">
defineProps<{ title: string; bars: Array<{ label: string; value: number }>; unit: string; accent: string; ink: string; muted: string }>()
</script>
<template>
  <figure class="flex flex-col h-full" :style="{ '--accent': accent, '--ink': ink, '--muted': muted }">
    <figcaption v-if="title" data-motion="title">{{ title }}</figcaption>
    <div class="flex flex-1 items-end">
      <section v-for="(bar, i) in bars" :key="bar.label" class="flex flex-col justify-end h-full flex-1" :class="{ last: i === bars.length - 1 }">
        <b data-motion="value">{{ bar.value }}{{ unit }}</b>
        <i data-motion="bar" :style="{ height: `${(bar.value / Math.max(...bars.map(item => item.value))) * 74}%` }" />
        <span>{{ bar.label }}</span>
      </section>
    </div>
  </figure>
</template>
<style scoped>
figure { margin: 0; font-family: Archivo, system-ui, sans-serif; color: var(--ink) }
figcaption { font-size: 48px; font-weight: 700; margin-bottom: 20px }
div { gap: 28px; min-height: 0 }
b { font-size: 46px; font-weight: 800; font-variant-numeric: tabular-nums }
i { margin: 10px 0 16px; background: var(--muted); transform-origin: 50% 100% }
.last i { background: var(--accent) }
span { font-size: 32px; font-weight: 500 }
</style>

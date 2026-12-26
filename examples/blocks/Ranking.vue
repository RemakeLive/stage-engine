<script setup lang="ts">
defineProps<{ title: string; rows: Array<{ name: string; value: number }>; accent: string; ink: string; paper: string }>()
</script>
<template>
  <section :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <h2 data-motion="title">{{ title }}</h2>
    <div v-for="(row, i) in rows" :key="row.name" class="flex items-center" :class="{ first: !i }" data-motion="row">
      <b>{{ i + 1 }}</b><span>{{ row.name }}</span><strong>{{ row.value.toLocaleString('es') }}</strong>
    </div>
  </section>
</template>
<style scoped>
section { font-family: Archivo, system-ui, sans-serif; color: var(--ink) }
h2 { margin: 0; padding: 16px 28px 18px; background: var(--ink); color: var(--paper); font-size: 34px; font-weight: 700 }
div { gap: 22px; padding: 14px 28px; background: var(--paper); font-size: 36px; border-top: 2px solid color-mix(in srgb, var(--ink) 16%, var(--paper)) }
b { width: 34px; font-weight: 900 } span { flex: 1; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } strong { font-weight: 800; font-variant-numeric: tabular-nums }
.first { padding: 20px 28px; background: var(--accent); color: var(--paper); font-size: 46px; border: 0 }
</style>

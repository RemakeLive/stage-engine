<script setup lang="ts">
defineProps<{ title: string; rows: Array<{ name: string; minutes: number }>; line: string; ink: string }>()
</script>
<template>
  <main class="flex flex-col h-full" :style="{ '--line': line, color: ink }">
    <h2 data-motion="title">{{ title }}</h2>
    <section v-for="(row, i) in rows" :key="row.name" :class="{ best: i === rows.length - 1 }">
      <h3 :data-motion="`row-${i + 1}`">{{ row.name }}</h3>
      <div><i :data-motion="`bar-${i + 1}`" :style="{ width: `${(row.minutes / rows[0].minutes) * 74}%` }" /><b :data-motion="`row-${i + 1}`">{{ row.minutes }}<small> min</small></b></div>
    </section>
  </main>
</template>
<style scoped>
main { padding: 100px 110px 0; font-family: Archivo, system-ui, sans-serif }
h2 { margin: 0 0 70px; max-width: 1500px; font-size: 104px; line-height: 1.02; font-weight: 800; letter-spacing: -.035em }
h3 { margin: 0 0 14px; font-size: 42px; font-weight: 600 }
section { margin-bottom: 44px }
div { display: flex; align-items: center; gap: 36px }
i { height: 132px; background: #a9b4c4; transform-origin: 0 }
.best i { background: var(--line) }
b { font-size: 150px; line-height: 1; font-weight: 900; font-stretch: 72%; letter-spacing: -.03em; white-space: nowrap }
small { font-size: 50px; font-weight: 700; letter-spacing: 0 }
</style>

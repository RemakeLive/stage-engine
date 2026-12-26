<script setup lang="ts">
import { useLayer } from '@remakelive/stage-engine/component'
defineProps<{ title: string; stops: Array<{ name: string; note: string }>; line: string; ink: string }>()
const layer = useLayer()
</script>
<template>
  <main class="h-full" :style="{ '--line': line, color: ink }">
    <h2 data-motion="title">{{ title }}</h2>
    <div class="route" :style="{ gridTemplateColumns: `repeat(${stops.length}, 1fr)` }">
      <section v-for="(stop, i) in stops" :key="stop.name" :class="{ now: layer.step === i + 1 }">
        <i :data-motion="`track-${i + 1}`" /><b :data-motion="`stop-${i + 1}`" />
        <h3 :data-motion="`text-${i + 1}`">{{ stop.name }}</h3><p :data-motion="`text-${i + 1}`">{{ stop.note }}</p>
      </section>
    </div>
  </main>
</template>
<style scoped>
main { padding: 100px 0 0; font-family: Archivo, system-ui, sans-serif }
h2 { margin: 0 110px 190px; max-width: 1500px; font-size: 104px; line-height: 1.02; font-weight: 800; letter-spacing: -.035em }
.route { display: grid; padding-right: 60px }
section { position: relative; padding: 130px 30px 0 110px }
i { position: absolute; left: 0; right: -1px; top: 24px; height: 44px; background: var(--line); transform-origin: 0 }
b { position: absolute; left: 110px; top: 0; width: 92px; height: 92px; border: 20px solid var(--line); border-radius: 50%; background: #fff; transition: background .3s }
.now b { background: #ff8a1f }
h3 { margin: 0; font-size: 58px; line-height: 1.05; font-weight: 800; letter-spacing: -.02em }
p { margin: 14px 0 0; font-size: 36px; line-height: 1.3; font-weight: 500 }
</style>

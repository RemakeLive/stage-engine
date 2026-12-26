<script setup lang="ts">
import { ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
const props = defineProps<{ from: number; to: number; ink: string; accent: string }>()
const now = ref(props.from)
// Goes past the station and comes back, like a hand on the knob.
onFrame(time => {
  const t = Math.min(1, Math.max(0, (time - 350) / 2100))
  const eased = t < .72 ? (1 - (1 - t / .72) ** 3) * 1.12 : 1.12 - .12 * (1 - (1 - (t - .72) / .28) ** 2)
  now.value = props.from + (props.to - props.from) * eased
})
const marks = Array.from({ length: 301 }, (_, i) => 80 + i / 10)
</script>
<template>
  <main :style="{ color: ink }">
    <h1 data-motion="number">{{ now.toFixed(1) }}</h1>
    <div class="scale" data-motion="scale"><div :style="{ transform: `translateX(${960 - (now - 80) * 300}px)` }">
      <i v-for="(mark, i) in marks" :key="i" :style="{ left: `${i * 30}px`, height: i % 10 ? (i % 5 ? '60px' : '90px') : '140px' }"><b v-if="i % 10 === 0">{{ mark }}</b></i>
    </div></div>
    <span data-motion="needle" :style="{ background: accent }" />
    <p data-motion="name">Onda Corta FM</p>
  </main>
</template>
<style scoped>
main { position: relative; height: 100%; overflow: hidden; font-family: Archivo, system-ui, sans-serif; font-weight: 900 }
h1 { position: absolute; top: 40px; left: 0; right: 0; margin: 0; text-align: center; font-size: 600px; line-height: 1; font-stretch: 72%; letter-spacing: -.04em; font-variant-numeric: tabular-nums }
.scale { position: absolute; left: 0; right: 0; top: 700px; height: 230px }
i { position: absolute; top: 0; width: 6px; margin-left: -3px; background: currentColor }
i b { position: absolute; top: 152px; left: 50%; translate: -50%; font-size: 48px; font-style: normal; font-weight: 700 }
span { position: absolute; left: 951px; top: 668px; width: 18px; height: 210px; transform-origin: 50% 0 }
p { position: absolute; right: 80px; bottom: 44px; margin: 0; font-size: 52px; font-weight: 800; font-stretch: 112% }
</style>

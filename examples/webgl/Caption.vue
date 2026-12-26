<script setup lang="ts">
import { computed } from 'vue'
import { useLayer } from '@remakelive/stage-engine/component'

const props = defineProps<{ title: string; text: string; chapter: string; ink?: string; altitude?: number }>()
const layer = useLayer()
const progress = (delay: number, duration: number) => layer.reducedMotion ? 1 : Math.max(0, Math.min(1, (layer.time - delay) / duration))
const ease = (x: number) => 1 - (1 - x) ** 3
const title = computed(() => props.altitude ? `${Math.round(props.altitude * ease(progress(100, 850)))} ${props.title}` : props.title)
const reveal = (index: number) => {
  const shown = ease(progress(70 + 95 * index, 510))
  return { opacity: shown, transform: `translateY(${110 * (1 - shown)}%) rotate(${4 * (1 - shown)}deg)` }
}
</script>
<template>
  <article :style="{ color: ink ?? '#fff' }">
    <header :style="{ opacity: progress(0, 160) }"><i :style="{ transform: `scaleX(${ease(progress(0, 450))})` }" />{{ chapter }}</header>
    <h2><b v-for="(word, i) in title.split(' ')" :key="i" :style="reveal(i)">{{ word }}</b></h2>
    <p :style="{ clipPath: `inset(0 ${100 * (1 - ease(progress(440, 600)))}% 0 0)` }">{{ text }}</p>
  </article>
</template>
<style scoped>
article { width: 100%; font-family: Archivo, system-ui, sans-serif; text-shadow: 0 2px 18px #00163844 }
header { display: flex; gap: 16px; align-items: center; font-size: 23px; font-weight: 700; letter-spacing: .16em }
i { width: 66px; height: 6px; background: #ffb34b; transform-origin: left }
h2, p { margin: 10px 0 0; overflow: hidden }
b { display: inline-block; margin-right: .2em; transform-origin: left bottom }
h2 { font-size: 90px; line-height: 1.12; font-weight: 900; font-stretch: 112%; letter-spacing: -.035em; font-variant-numeric: tabular-nums }
p { font-size: 36px; line-height: 1.24; font-weight: 500; text-wrap: balance }
</style>

<script setup lang="ts">
import { ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
defineProps<{ from: string; to: string }>()
const shift = ref(0)
onFrame(time => { shift.value = (time / 9000) % 1 })
</script>
<template>
  <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" class="w-full h-full" :style="{ background: from }">
    <circle v-for="n in 9" :key="n" cx="1500" cy="1080" :r="(n - 1 + shift) * 190" fill="none" :stroke="to" :stroke-width="58" :opacity="Math.min(1, (9 - n - shift) / 3)" />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { DEFAULT_MOTION_EASING, parseEasing } from '../../src/index.ts'

const { ease = DEFAULT_MOTION_EASING } = defineProps<{ ease?: string }>()
const line = computed(() => {
  const curve = parseEasing(ease) ?? (t => t)
  return `M${Array.from({ length: 81 }, (_, i) => `${(i / 80) * 100} ${(100 - curve(i / 80) * 100).toFixed(2)}`).join('L')}`
})
</script>

<template><svg class="curve" viewBox="-6 -32 112 164" preserveAspectRatio="none" aria-hidden="true"><path class="frame" d="M0 0H100M0 100H100" /><path :d="line" /></svg></template>

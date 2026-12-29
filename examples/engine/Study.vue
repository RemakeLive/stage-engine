<script setup>
defineProps({ index: Number })
</script>

<template>
  <div class="study" :class="'study-' + index">
    <div v-for="n in 12" :key="n" class="part" :style="{ '--n': n }">
      <div data-motion="unit" />
    </div>
  </div>
</template>

<style scoped>
.study { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; gap: 8px }
.part { width: 42px; height: 175px }
.part > div { width: 100%; height: 100%; background: #fffeeb; border: 1.5px solid #252423;
  box-shadow: 5px 5px #cac9af, 6px 6px #252423; border-radius: 21px }
.study-0 { transform: translateY(60px) skewX(-15deg) }
.study-1 .part, .study-2 .part { position: absolute; height: 320px; transform: rotate(calc(30deg * var(--n))) }
.study-1 .part > div, .study-2 .part > div { height: 42px; transform-origin: center 160px }
.study-2 .part > div { width: 8px; height: 130px; margin: auto; box-shadow: none }
.study-3 .part > div { border-radius: 4px }
.study-4 .part { width: 56px; height: 56px }
.study-4 .part > div { border-radius: 8px }
</style>

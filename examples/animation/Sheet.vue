<script setup lang="ts">
defineProps<{ color: string }>()
</script>
<template><div class="w-full h-full" :style="{ background: color }" /></template>

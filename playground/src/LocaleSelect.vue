<script setup lang="ts">
import { locale, localeNames, setLocale } from './locale.ts'

defineProps<{ label: string }>()
</script>

<template>
  <select :aria-label="label" :title="label" :value="locale" :lang="locale" @change="setLocale(($event.target as HTMLSelectElement).value)">
    <option v-for="(name, code) in localeNames" :key="code" :value="code" :lang="code">{{ name }}</option>
  </select>
</template>

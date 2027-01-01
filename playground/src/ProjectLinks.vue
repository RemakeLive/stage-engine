<script setup lang="ts">
import { Check } from '@lucide/vue'
import { t, locale } from './i18n.ts'
import { thumbnail } from './project-api.ts'
import { useDirectory } from './use-directory.ts'
import { embedded } from './embed.ts'

defineProps<{ current: string }>()
defineEmits<{ open: [id: string] }>()
const stage3d = import.meta.env.VITE_STAGE_3D === '1' && !embedded
const { items, failed, refresh } = useDirectory()
</script>

<template>
  <button v-if="failed" @click="refresh">{{ locale === 'es' ? 'Catálogo no disponible · Reintentar' : 'Catalog unavailable · Retry' }}</button>
  <p v-else-if="!items" role="status">{{ locale === 'es' ? 'Buscando proyectos…' : 'Finding projects…' }}</p>
  <template v-if="stage3d">
    <h2><a href="./stage-3d/" target="_blank" rel="noopener">Stage 3D ↗</a> · {{ locale === 'es' ? 'Editar una copia en otra pestaña' : 'Edit a copy in a new tab' }}</h2>
    <nav class="examples" aria-label="Stage 3D">
      <a v-for="item in items?.projects.filter(row => row.editor === 'stage-3d')" :key="item.id" :href="'./stage-3d/?project=' + item.id" target="_blank" rel="noopener"
        :title="item.description[locale]">
        <img :src="thumbnail(item)" referrerpolicy="no-referrer" crossorigin="anonymous" alt="" width="96" height="54" loading="lazy">
        <span>{{ item.title[locale] }}<small>{{ item.duration / 1000 }} s · {{ (item.bytes / 1048576).toFixed(1) }} MiB ↗</small></span>
      </a>
    </nav>
  </template>
  <template v-if="items">
    <h2>{{ t('Ejemplos') }}</h2>
    <nav :aria-label="t('Ejemplos')" class="examples">
      <button v-for="item in items.projects.filter(row => row.editor === 'stage-2d')" :key="item.id"
        :title="item.description[locale]" :aria-current="item.id === current" @click="$emit('open', item.id)">
        <img :src="thumbnail(item)" referrerpolicy="no-referrer" crossorigin="anonymous" alt="" width="480" height="270" loading="lazy">
        <span>{{ item.title[locale] }}<small>{{ item.category[locale] }}</small></span>
        <Check v-if="item.id === current" />
      </button>
    </nav>
  </template>
</template>

<style scoped>
a { color: var(--accent-text) }
nav a { display:flex; gap:10px; padding:6px 9px; align-items:center; text-decoration:none; border-radius:6px; color:var(--text); overflow-wrap:anywhere }
nav a:hover, nav a:focus-visible { background:var(--hover) }
nav img { aspect-ratio:16/9; object-fit:cover }
</style>

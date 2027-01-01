<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Search } from '@lucide/vue'
import { t, locale } from './i18n.ts'
import { thumbnail, transferBytes } from './project-api.ts'
import { useDirectory } from './use-directory.ts'
import { embedded } from './embed.ts'

defineProps<{ current: string }>()
defineEmits<{ open: [id: string] }>()
const stage3d = import.meta.env.VITE_STAGE_3D === '1' && !embedded
const { items, failed, refresh } = useDirectory()
const query = ref('')
const search = computed(() => locale.value === 'es' ? 'Buscar ejemplos' : 'Search examples')
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const projects = computed(() => {
  const term = normalize(query.value.trim())
  return items.value?.projects.filter(item => (stage3d || item.editor === 'stage-2d') &&
    normalize([item.id, item.editor === 'stage-3d' && item.tour?.id, item.editor === 'stage-3d' && item.tour?.name, item.title.es, item.title.en, item.editor, item.description[locale.value]].join(' ')).includes(term)) ?? []
})
</script>

<template>
  <button v-if="failed" @click="refresh">{{ locale === 'es' ? 'Catálogo no disponible · Reintentar' : 'Catalog unavailable · Retry' }}</button>
  <p v-else-if="!items" role="status">{{ locale === 'es' ? 'Buscando proyectos…' : 'Finding projects…' }}</p>
  <template v-else>
    <button v-if="stage3d && items.partial" @click="refresh">{{ locale === 'es' ? 'Faltan recorridos 3D · Reintentar' : 'Some 3D tours are unavailable · Retry' }}</button>
    <header class="filter">
      <h2>{{ t('Ejemplos') }} <span>{{ projects.length }}</span></h2>
      <label><Search /><input type="search" :placeholder="search" :aria-label="search" v-model="query"></label>
    </header>
    <nav :aria-label="t('Ejemplos')" class="examples">
      <button v-for="item in projects" :key="item.id" :data-project="item.id"
        :title="item.description[locale]" :aria-current="item.id === current" @click="$emit('open', item.id)">
        <img :src="thumbnail(item)" referrerpolicy="no-referrer" crossorigin="anonymous" alt="" width="480" height="270" loading="lazy">
        <span>{{ item.title[locale] }}<small v-if="item.editor === 'stage-2d'">{{ item.category[locale] }}</small>
          <small v-else>Stage 3D · {{ item.duration / 1000 }}&nbsp;s · {{ (transferBytes(item) / 1048576).toFixed(1) }}&nbsp;MiB</small>
        </span>
        <Check v-if="item.id === current" />
      </button>
    </nav>
    <p v-if="!projects.length" role="status">{{ locale === 'es' ? 'Sin resultados' : 'No matching examples' }}</p>
  </template>
</template>

<style scoped>
.filter { position: sticky; top: -10px; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--panel); border-top: 1px solid var(--line); padding: 8px 9px; margin-top: 8px }
.filter h2 { display: flex; gap: 6px; padding: 0; margin: 0; border: 0 }
.filter span, .filter svg { color: var(--muted) }
.filter label { position: relative; width: 52% }
.filter svg { position: absolute; width: 14px; top: 50%; left: 10px; transform: translateY(-50%); pointer-events: none }
.filter input { width: 100%; padding-left: 30px }
.examples button { scroll-margin-top: 55px; min-width: 0; white-space: normal; overflow-wrap: anywhere }
.examples span { min-width: 0 }
.examples img { flex: none; aspect-ratio: 16 / 9; object-fit: cover }
</style>

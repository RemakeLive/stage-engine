<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, Search } from '@lucide/vue'
import { t, locale } from './i18n.ts'
import { thumbnail, transferBytes, type ProjectTag } from './project-api.ts'
import { useDirectory } from './use-directory.ts'
import { embedded } from './embed.ts'

defineProps<{ current: string }>()
defineEmits<{ open: [id: string] }>()
const stage3d = import.meta.env.VITE_STAGE_3D === '1' && !embedded
const { items, failed, refresh } = useDirectory()
const query = ref('')
const search = computed(() => locale.value === 'es' ? 'Buscar ejemplos' : 'Search examples')
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const selectedTag = ref('')
const editor = ref('')
const available = computed(() => items.value?.projects.filter(item => stage3d || item.editor === 'stage-2d') ?? [])
const tags = computed(() => {
  const choices = new Map(available.value.flatMap(item => (item.tags ?? []).map(tag => [tag.id, tag] as const)))
  return [...choices.values()].sort((a, b) => a[locale.value].localeCompare(b[locale.value], locale.value))
})
watch(tags, options => {
  if (!options.some(t => t.id === selectedTag.value)) selectedTag.value = ''
})
const frequency = computed(() => {
  const counts = new Map<string, number>()
  for (const item of available.value) for (const tag of item.tags ?? []) {
    counts.set(tag.id, (counts.get(tag.id) ?? 0) + 1)
  }
  return counts
})
function featured(options: readonly ProjectTag[]) {
  const selected = options.find(t => t.id === selectedTag.value)
  const rarest = selected ?? options.reduce((a, b) => frequency.value.get(a.id)! <= frequency.value.get(b.id)! ? a : b)
  return rarest[locale.value]
}
const projects = computed(() => {
  const term = normalize(query.value.trim())
  return available.value.filter(item => (!editor.value || editor.value === item.editor) &&
    (!selectedTag.value || item.tags?.some(tag => tag.id === selectedTag.value)) &&
    normalize([item.id, ...(item.tags ?? []).flatMap(tag => [tag.id, tag.en, tag.es]),
      item.editor === 'stage-2d' && item.category[locale.value], item.editor === 'stage-3d' && item.tour?.id, item.editor === 'stage-3d' && item.tour?.name, item.title.es, item.title.en, item.editor, item.description[locale.value]].filter(Boolean).join(' ')).includes(term))
})
const groups = computed(() => [
  { id: 'stage-2d', name: 'Vue' },
  { id: 'stage-3d', name: 'Stage 3D' },
].map(group => ({ ...group, rows: projects.value.filter(item => item.editor === group.id) })).filter(g => g.rows.length))
</script>

<template>
  <button v-if="failed" @click="refresh">{{ locale === 'es' ? 'Catálogo no disponible · Reintentar' : 'Catalog unavailable · Retry' }}</button>
  <p v-else-if="!items" role="status">{{ locale === 'es' ? 'Buscando proyectos…' : 'Finding projects…' }}</p>
  <template v-else>
    <button v-if="stage3d && items.partial" @click="refresh">{{ locale === 'es' ? 'Faltan recorridos 3D · Reintentar' : 'Some 3D tours are unavailable · Retry' }}</button>
    <header class="filter">
      <h2 aria-live="polite">{{ t('Ejemplos') }} <span>{{ projects.length }}</span></h2>
      <label><Search /><input type="search" :placeholder="search" :aria-label="search" v-model="query"></label>
      <div v-if="tags.length || stage3d" class="facets">
        <select v-if="stage3d" v-model="editor" :aria-label="locale === 'es' ? 'Tipo de proyecto' : 'Project type'">
          <option value="">{{ locale === 'es' ? 'Todos los tipos' : 'All types' }}</option>
          <option value="stage-2d">Vue</option>
          <option value="stage-3d">Stage 3D</option>
        </select>
        <select v-if="tags.length" v-model="selectedTag" :aria-label="locale === 'es' ? 'Etiqueta' : 'Tag'">
          <option value="">{{ locale === 'es' ? 'Todas las etiquetas' : 'All tags' }}</option>
          <option v-for="tag in tags" :key="tag.id" :value="tag.id">{{ tag[locale] }}</option>
        </select>
      </div>
    </header>
    <nav :aria-label="t('Ejemplos')" class="examples">
      <template v-for="group in groups" :key="group.id">
        <h3 v-if="stage3d">{{ group.name }} · {{ group.rows.length }}</h3>
        <button v-for="item in group.rows" :key="item.id" :data-project="item.id"
          :title="item.description[locale]" :aria-current="item.id === current" @click="$emit('open', item.id)">
          <img :src="thumbnail(item)" referrerpolicy="no-referrer" crossorigin="anonymous" alt="" width="480" height="270" loading="lazy">
          <span>{{ item.title[locale] }}<small v-if="item.editor === 'stage-2d'">{{ item.category[locale] }}<template v-if="item.duration"> · {{ item.duration / 1000 }}&nbsp;s</template></small>
            <small v-else>{{ item.duration / 1000 }}&nbsp;s · {{ (transferBytes(item) / 1048576).toFixed(1) }}&nbsp;MiB</small>
            <small v-if="item.dimensions || item.tags?.length" class="details"
              :title="item.tags?.map(t => t[locale]).join(', ')">
              <template v-if="item.dimensions">{{ item.dimensions.width }}×{{ item.dimensions.height }}</template>
              <template v-if="item.tags?.length">{{ item.dimensions ? ' · ' : '' }}{{ featured(item.tags) }}</template>
            </small>
          </span>
          <Check v-if="item.id === current" />
        </button>
      </template>
    </nav>
    <p v-if="!projects.length" role="status">{{ locale === 'es' ? 'Sin resultados' : 'No matching examples' }}</p>
  </template>
</template>

<style scoped>
.filter { position: sticky; top: -10px; flex-wrap: wrap; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--panel); border-top: 1px solid var(--line); padding: 8px 9px; margin-top: 8px }
.facets { display: flex; width: 100%; gap: 8px }
.facets select { min-width: 0; flex: 1; height: 30px; padding-inline: 7px }
.examples h3 { grid-column: 1 / -1; font-size: 12px; color: var(--accent-text); margin: 10px 9px 4px }
.examples .details { color: var(--muted); font-size: 11px }
.filter h2 { display: flex; gap: 6px; padding: 0; margin: 0; border: 0 }
.filter span, .filter svg { color: var(--muted) }
.filter label { position: relative; width: 52% }
.filter svg { position: absolute; width: 14px; top: 50%; left: 10px; transform: translateY(-50%); pointer-events: none }
.filter input { width: 100%; padding-left: 30px }
.examples button { scroll-margin-top: 94px; min-width: 0; white-space: normal; overflow-wrap: anywhere }
.examples span { min-width: 0 }
.examples img { flex: none; aspect-ratio: 16 / 9; object-fit: cover }
</style>

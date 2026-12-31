<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { locale } from './i18n.ts'
import { catalog, thumbnail, type Project } from './project-api.ts'

const items = shallowRef<Project[]>([])
const failed = ref(false)
let current: AbortController | undefined
async function discover() {
  failed.value = false
  const job = current = new AbortController()
  try {
    items.value = await catalog(AbortSignal.any([job.signal, AbortSignal.timeout(10000)]))
    failed.value = !items.value.length
  } catch { if (!job.signal.aborted) failed.value = true }
}
onBeforeUnmount(() => current?.abort())
void discover()
</script>

<template>
  <h2><a href="./stage-3d/" target="_blank" rel="noopener">Stage 3D ↗</a> · {{ locale === 'es' ? 'Editar una copia en otra pestaña' : 'Edit a copy in a new tab' }}</h2>
  <button v-if="failed" @click="discover">{{ locale === 'es' ? 'Catálogo no disponible · Reintentar' : 'Catalog unavailable · Retry' }}</button>
  <p v-else-if="!items.length" role="status">{{ locale === 'es' ? 'Buscando proyectos…' : 'Finding projects…' }}</p>
  <nav v-else class="examples" aria-label="Stage 3D">
    <a v-for="item in items" :key="item.id" :href="'./stage-3d/?project=' + item.id" target="_blank" rel="noopener"
      :title="item.description[locale]">
      <img :src="thumbnail(item)" referrerpolicy="no-referrer" alt="" width="96" height="54" loading="lazy">
      <span>{{ item.title[locale] }}<small>{{ item.duration / 1000 }} s · {{ (item.bytes / 1048576).toFixed(1) }} MiB ↗</small></span>
    </a>
  </nav>
</template>

<style scoped>
a { color: var(--accent-text) }
nav a { display:flex; gap:10px; padding:6px 9px; align-items:center; text-decoration:none; color:var(--text); border-radius:6px; overflow-wrap:anywhere }
nav a:hover, nav a:focus-visible { background:var(--hover) }
nav img { aspect-ratio:16/9; object-fit:cover }
</style>

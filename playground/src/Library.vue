<script setup lang="ts">
import { t, locale, type Message } from './i18n.ts'
import { Search, Zap } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useDirectory } from './use-directory.ts'
import { thumbnail, type BlockEntry } from './project-api.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const emit = defineEmits<{ added: [] }>()
const query = ref('')
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const { document, selection, run } = studio
const { items, failed, refresh } = useDirectory()
const matches = computed(() => {
  const groups: Array<[Message, BlockEntry[]]> = [['Se abren con una señal', []], ['Para la escena actual', []]]
  for (const block of items.value?.blocks ?? []) {
    if (normalize([block.title.en, block.title.es, block.id, block.signal?.name].join(' ')).includes(normalize(query.value))) {
      groups[block.signal ? 0 : 1]![1].push(block)
    }
  }
  return groups.filter(([, rows]) => rows.length)
})

async function add({ id: block, signal }: BlockEntry) {
  const scene = selection.scene || document.value.scenes[0]?.id
  if (!signal && !scene) return
  const before = new Set(document.value.scenes.flatMap(row => row.layers.map(layer => `${row.id}/${layer.id}`)))
  if (!await run('add_block', { block, ...(!signal && { scene }) })) return
  for (const row of document.value.scenes) for (const layer of row.layers) {
    if (before.has(`${row.id}/${layer.id}`)) continue
    await run('select', { scene: row.id, layer: layer.id })
    await run('preview_scene', { scene: row.id })
    emit('added')
  }
}
</script>

<template>
  <div class="library" role="region" :aria-label="t('Biblioteca')">
    <label class="search"><Search /><input v-model="query" type="search" :placeholder="t('Buscar bloques')" :aria-label="t('Buscar bloques')"></label>
    <button v-if="failed" @click="refresh">{{ locale === 'es' ? 'Reintentar' : 'Retry' }}</button>
    <p v-else-if="!items" role="status">{{ t('Cargando proyecto…') }}</p>
    <p v-else-if="!matches.length" class="hint">{{ t('No hay bloques que coincidan.') }}</p>
    <section v-for="[title, names] in matches" :key="title">
      <h2>{{ t(title) }}</h2>
      <div class="cards">
        <button v-for="item in names" :key="item.id" :aria-label="t('Añadir {name}', { name: item.title[locale] })" @click="add(item)">
          <img :src="thumbnail(item)" crossorigin="anonymous" referrerpolicy="no-referrer" alt="" loading="lazy" width="480" height="270">
          <span>{{ item.title[locale] }}<small v-if="item.signal?.name" class="signal"><Zap />{{ item.signal?.name }}</small></span>
        </button>
      </div>
    </section>
  </div>
</template>

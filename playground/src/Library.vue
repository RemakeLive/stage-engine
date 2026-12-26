<script setup lang="ts">
import { t, type Message } from './i18n.ts'
import { Search, Zap } from '@lucide/vue'
import { computed, ref } from 'vue'
import { blockNames, catalog, type BlockName } from '../../examples/blocks/catalog.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const emit = defineEmits<{ added: [] }>()
const query = ref('')
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const { document, selection, run } = studio
const signalOf = (name: BlockName) => (catalog[name] as { signal?: { name: string } }).signal?.name
const blockTitles = { alert: 'Aviso', gift: 'Regalo', chat: 'Comentario', stinger: 'Transición', lowerThird: 'Rótulo', headline: 'Titular', score: 'Marcador', goal: 'Meta', ticker: 'Cinta', ranking: 'Clasificación', chart: 'Gráfico', countdown: 'Cuenta atrás', vinyl: 'Vinilo', pulse: 'Pulso BPM', backdrop: 'Fondo' } as const satisfies Record<BlockName, Message>
const groups: Array<[Message, BlockName[]]> = [
  ['Se abren con una señal', blockNames.filter(signalOf)],
  ['Para la escena actual', blockNames.filter(name => !signalOf(name))],
]

const matches = computed(() => groups.map(([title, names]) => ({
  title, names: names.filter(name => normalize(`${t(blockTitles[name])} ${catalog[name].title} ${signalOf(name) ?? ''} ${name}`).includes(normalize(query.value))),
})).filter(group => group.names.length))

async function add(block: BlockName) {
  const signal = signalOf(block)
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
    <p v-if="!matches.length" class="hint">{{ t('No hay bloques que coincidan.') }}</p>
    <section v-for="{ title, names } in matches" :key="title">
      <h2>{{ t(title) }}</h2>
      <div class="cards">
        <button v-for="name in names" :key="name" :aria-label="t('Añadir {name}', { name: t(blockTitles[name]) })" @click="add(name)">
          <img :src="`./thumbnails/block-${name}.jpg`" alt="" loading="lazy" width="480" height="270">
          <span>{{ t(blockTitles[name]) }}<small v-if="signalOf(name)" class="signal"><Zap />{{ signalOf(name) }}</small></span>
        </button>
      </div>
    </section>
  </div>
</template>

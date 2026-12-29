<script setup lang="ts">
import { t } from './i18n.ts'
import { ChevronRight, Copy, Eye, EyeOff, FileCode2, GripVertical, ListOrdered, Lock, LockOpen, Plus, Trash2, Zap, Search, Activity } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { Scene } from '../../src/index.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const emit = defineEmits<{ code: [component: string]; library: []; motion: [] }>()
const { document, selection, run, state, locked } = studio
const outline = ref<HTMLElement>()
watch([outline, () => selection.scene, () => selection.layer], () => {
  outline.value?.querySelector('.layer.chosen')?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })
const folded = ref(false)
watch([studio.projectRevision, () => selection.scene], () => { folded.value = false })
const foldLabel = computed(() => t(folded.value ? 'Mostrar capas de la escena' : 'Ocultar capas de la escena'))
const component = ref('')
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const layers = computed(() => scene.value?.layers ?? [])
const components = computed(() => Object.keys(document.value.components))
const filter = ref('')
const motions = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return [...layers.value].reverse().flatMap(layer => (layer.motions ?? []).map((motion, index) => {
    const name = [layer.name ?? layer.id, motion.target, Object.keys(motion.properties).join(', ')].filter(Boolean).join(' · ')
    return { name, id: layer.id, index }
  }).filter(item => item.name.toLowerCase().includes(term)))
})
async function editMotion(layer: string, motion: number) {
  if (await run('select', { scene: selection.scene, layer, motion })) emit('motion')
}
const active = computed(() => new Set(state.value?.active.map(item => item.scene)))
const dragged = ref<{ kind: 'scene' | 'layer'; id: string }>()
const over = ref('')

function free(base: string, used: string[]) {
  let id = base
  for (let i = 2; used.includes(id); i++) id = `${base}-${i}`
  return id
}
const hint = (row: Scene) => {
  if (typeof row.start === 'object') return row.start.signal
  const place = document.value.sequence?.scenes.indexOf(row.id) ?? -1
  return place >= 0 ? String(place + 1) : row.start === 'load' ? t('Al cargar') : ''
}

async function open(id: string) {
  await run('select', { scene: id })
  await run('preview_scene', { scene: id })
}
async function addScene() {
  const id = free('escena', document.value.scenes.map(row => row.id))
  if (!await run('add_scene', { scene: { id, duration: 4000 } })) return
  if (document.value.sequence) await run('set_sequence', { scenes: [...document.value.sequence.scenes, id], loop: document.value.sequence.loop })
  await open(id)
}
async function addComponent() {
  const id = free('componente', components.value)
  const source = '<script setup lang="ts">\ndefineProps<{ text: string }>()\n<\/script>\n\n<template>\n  <h1 data-motion="title" class="text-white font-bold">{{ text }}</h1>\n</template>\n\n<style scoped>\nh1 { margin: 0; font-size: 120px }\n</style>\n'
  if (await run('set_component', { id, source })) emit('code', id)
}
async function addLayer(name: string) {
  const id = free(name, layers.value.map(layer => layer.id))
  const place = selection.scene
  component.value = ''
  if (await run('add_layer', { scene: place, layer: { id, component: name } })) run('select', { scene: place, layer: id })
}
function drop(kind: 'scene' | 'layer', id: string) {
  const from = dragged.value
  dragged.value = undefined
  over.value = ''
  if (from?.kind !== kind || from.id === id) return
  if (kind === 'layer') run('update_layer', { scene: selection.scene, layer: from.id, changes: {}, index: layers.value.findIndex(row => row.id === id) })
  else run('update_scene', { scene: from.id, changes: {}, index: document.value.scenes.findIndex(row => row.id === id) })
}
function toggleLock(id: string) {
  const key = `${selection.scene}/${id}`
  if (!locked.delete(key)) locked.add(key)
}
</script>

<template>
  <div ref="outline" class="outline" :aria-label="t('Contenido')" role="region">
    <details class="components">
      <summary><ChevronRight /><h2>{{ t('Componentes') }}</h2><small>{{ components.length }}</small></summary>
      <div v-for="name in components" :key="name" class="item">
        <button class="pick" :title="`${name}.vue`" @click="emit('code', name)"><FileCode2 /><span>{{ name }}.vue</span></button>
        <span class="tools"><button class="icon" :aria-label="t('Eliminar {name}', { name })" :title="t('Eliminar')" @click="run('remove_component', { id: name })"><Trash2 /></button></span>
      </div>
      <button class="add" @click="addComponent"><Plus />{{ t('Componente nuevo') }}</button>
    </details>

    <details class="animations">
      <summary><ChevronRight /><h2>{{ t('Animaciones') }}</h2><small>{{ motions.length }}</small></summary>
      <label class="search"><Search /><input type="search" v-model="filter" :placeholder="t('Buscar animaciones')" :aria-label="t('Buscar animaciones')"></label>
      <p v-if="!motions.length" class="hint">{{ t('Sin animaciones') }}</p>
      <div v-for="item in motions" :key="item.id + '/' + item.index" class="item" :class="{ chosen: selection.layer === item.id && selection.motion === item.index }">
        <button class="pick" :title="item.name" @click="editMotion(item.id, item.index)"><Activity /><span>{{ item.name }}</span></button>
      </div>
    </details>

    <div class="sequence-list">
    <details open class="sequences">
      <summary><ChevronRight /><h2>{{ t('Líneas de tiempo') }}</h2><small>{{ document.scenes.length }}</small></summary>
      <template v-for="row in document.scenes" :key="row.id">
        <div
          class="item scene" :class="{ chosen: selection.scene === row.id, over: over === `scene/${row.id}` }" draggable="true"
          @dragstart="dragged = { kind: 'scene', id: row.id }" @dragover.prevent="over = `scene/${row.id}`" @dragend="over = ''" @drop.prevent="drop('scene', row.id)"
        >
          <button v-if="selection.scene === row.id" class="icon" :aria-label="foldLabel" :title="foldLabel"
            :aria-expanded="!folded" @click="folded = !folded"><ChevronRight :style="{ transform: folded ? undefined : 'rotate(90deg)' }" /></button>
          <button class="pick" :aria-label="row.id" :title="row.name ?? row.id" :aria-pressed="selection.scene === row.id && !selection.layer" @click="open(row.id)">
            <i class="live" :class="{ on: active.has(row.id) }" /><span>{{ row.name ?? row.id }}</span>
            <small v-if="hint(row)" :class="{ signal: typeof row.start === 'object' }"><Zap v-if="typeof row.start === 'object'" /><ListOrdered v-else-if="document.sequence?.scenes.includes(row.id)" />{{ hint(row) }}</small>
          </button>
        </div>
        <div v-if="selection.scene === row.id && !folded" class="layers" role="group" :aria-label="t('Capas')">
          <p v-if="!layers.length" class="hint">{{ t('Esta escena está vacía.') }} <button class="link" :aria-label="t('Añadir desde la biblioteca')" @click="emit('library')">{{ t('Añade un bloque') }}</button> {{ t('o una capa con uno de tus componentes.') }}</p>
          <div
            v-for="layer in [...layers].reverse()" :key="layer.id" class="item layer" :class="{ chosen: selection.layer === layer.id, hidden: layer.hidden, over: over === `layer/${layer.id}` }" :style="{ '--label': labelOf(scene, layer.id) }" draggable="true"
            @dragstart="dragged = { kind: 'layer', id: layer.id }" @dragover.prevent="over = `layer/${layer.id}`" @dragend="over = ''" @drop.prevent="drop('layer', layer.id)"
          >
            <GripVertical class="grip" />
            <button class="pick" :aria-label="layer.id" :title="layer.name ?? layer.id" :aria-pressed="selection.layer === layer.id" @click="run('select', { scene: selection.scene, layer: layer.id })"><i class="label" /><span>{{ layer.name ?? layer.id }}</span></button>
            <span class="tools">
              <button class="icon" :aria-label="t('Duplicar {name}', { name: layer.id })" :title="t('Duplicar')" @click="run('duplicate_layer', { scene: selection.scene, layer: layer.id })"><Copy /></button>
              <button class="icon" :class="{ kept: locked.has(`${selection.scene}/${layer.id}`) }" :aria-label="t(locked.has(`${selection.scene}/${layer.id}`) ? 'Desbloquear {name}' : 'Bloquear {name}', { name: layer.id })" :title="t('Bloquear en el lienzo')" @click="toggleLock(layer.id)"><Lock v-if="locked.has(`${selection.scene}/${layer.id}`)" /><LockOpen v-else /></button>
              <button class="icon" :class="{ kept: layer.hidden }" :aria-label="t(layer.hidden ? 'Mostrar {name}' : 'Ocultar {name}', { name: layer.id })" :title="t(layer.hidden ? 'Mostrar' : 'Ocultar')" @click="run('update_layer', { scene: selection.scene, layer: layer.id, changes: { hidden: layer.hidden ? null : true } })"><EyeOff v-if="layer.hidden" /><Eye v-else /></button>
            </span>
          </div>
          <button v-if="layers.length" class="insert-block" :aria-label="t('Añadir desde la biblioteca')" :title="t('Añadir desde la biblioteca')" @click="emit('library')"><Plus />{{ t('Añadir un bloque') }}</button>
          <select v-if="components.length" v-model="component" class="add" :aria-label="t('Añadir capa con un componente')" @change="addLayer(component)"><option value="" disabled>{{ t('Añadir capa con…') }}</option><option v-for="name in components" :key="name">{{ name }}</option></select>
        </div>
      </template>
    </details>
    <button class="icon" :aria-label="t('Añadir escena')" :title="t('Añadir escena')" @click="addScene"><Plus /></button>
    </div>
  </div>
</template>

<style src="./hierarchy.css"></style>

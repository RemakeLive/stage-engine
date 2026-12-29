<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus, Trash2 } from '@lucide/vue'
import { markerTimes, type Layer } from '../../src/index.ts'
import { t } from './i18n.ts'
import type { Studio } from './studio.ts'

const { studio, layer } = defineProps<{ studio: Studio; layer: Layer }>()
const id = ref('')
const markers = computed(() => layer.markers ?? {})
const times = computed(() => markerTimes(markers.value))
const inUse = (key: string) => layer.motions?.some(m => m.marker === key) ||
  Object.values(markers.value).some(m => typeof m !== 'number' && m.after === key)
function save(key: string, value?: NonNullable<Layer['markers']>[string]) {
  const { scene } = studio.selection
  const name = layer.id
  const source = markers.value
  const next = { ...source }
  if (value === undefined) delete next[key]
  else next[key] = value
  return studio.run('update_layer', { scene, layer: name, changes: { markers: Object.keys(next).length ? next : null } },
    () => studio.selection.scene === scene && studio.selection.layer === name && source === markers.value)
}

async function add() {
  if (!id.value || times.value.has(id.value)) return
  const active = studio.state.value?.active.findLast(row => row.scene === studio.selection.scene)
  if (await save(id.value, Math.max(0, Math.round((active?.time ?? 0) - (layer.start ?? 0))))) id.value = ''
}

function update(key: string, input: HTMLInputElement | HTMLSelectElement) {
  const old = markers.value[key]!
  const time = times.value.get(key)!
  if (input instanceof HTMLSelectElement) {
    const after = input.value
    input.value = typeof old === 'number' ? '' : old.after
    void save(key, after ? { after, offset: time - times.value.get(after)! } : time)
  } else {
    const value = input.valueAsNumber
    input.value = String(typeof old === 'number' ? old : old.offset)
    if (Number.isFinite(value)) void save(key, typeof old === 'number' ? value : { ...old, offset: value })
  }
}
</script>

<template>
  <details class="marker-list">
    <summary>{{ t('Marcadores') }} · {{ times.size }}</summary>
    <div v-for="(item, key) in markers" :key="key" class="marker-row">
      <b>{{ key }}</b><small>{{ times.get(key) }} ms</small>
      <button class="icon" :aria-label="t('Borrar marcador {id}', { id: key })" :disabled="inUse(key)" @click="save(key)"><Trash2 /></button>
      <select :aria-label="t('Referencia de {id}', { id: key })" :value="typeof item === 'number' ? '' : item.after" @change="update(key, $event.target as HTMLSelectElement)">
        <option value="">{{ t('Inicio de capa') }}</option>
        <option v-for="other in Object.keys(markers).filter(id => id !== key)" :key="other" :value="other">{{ other }}</option>
      </select>
      <input type="number" step="any" :aria-label="t('Desfase de {id} (ms)', { id: key })" :value="typeof item === 'number' ? item : item.offset" @change="update(key, $event.target as HTMLInputElement)">
    </div>
    <form @submit.prevent="add">
      <input v-model.trim="id" required pattern="[a-zA-Z][a-zA-Z0-9_\-]*" maxlength="64" :aria-label="t('Nombre del marcador')" :placeholder="t('Nombre del marcador')">
      <button :disabled="!id || times.has(id)" :aria-label="t('Crear marcador en el cabezal')" :title="t('Crear marcador en el cabezal')"><Plus /></button>
    </form>
  </details>
</template>

<style scoped>
.marker-list summary { cursor: pointer; min-height: 30px; font-weight: 600 }
.marker-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr) 28px; align-items: center; gap: 4px; border-top: 1px solid var(--line); padding: 6px 0 }
b { overflow: hidden; text-overflow: ellipsis }
input,select { min-width: 0; width: 100% }
form { display: flex; gap: 4px; margin-top: 6px }
</style>

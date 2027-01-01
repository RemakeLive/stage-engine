<script setup lang="ts">
import { l } from '../i18n.ts'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Box, Boxes, Circle, Cone, Cylinder, Eye, EyeOff, Folder, Import, Lightbulb, Sparkles, Square, Sun, Torus, User, Video } from '@lucide/vue'
import { availableId, kinds, kindName, maxActors, maxLights, maxObjects, replace, title, type Actor, type Kind, type Item, type Model, type Rig } from './model.ts'
import { runtime } from './runtime.ts'

const props = defineProps<{ model: Model; id: string; time: number; autoKey: boolean; disabled: boolean }>()
const emit = defineEmits<{ select: [id: string]; edit: [model: Model, select?: string]; error: [message: string] }>()
const icons = { box: Box, sphere: Circle, torus: Torus, cylinder: Cylinder, cone: Cone, plane: Square, group: Folder, light: Lightbulb, model: Boxes, particles: Sparkles }
const tree = ref<HTMLElement>()
const upload = ref<HTMLInputElement>()
const reading = ref(false)
const full = computed(() => props.model.objects.length >= maxObjects)
const shapes: Kind[] = [...kinds, 'particles']
const rows = computed(() => {
  const result: { item: Item; depth: number; dim: boolean }[] = []
  const children = new Map<string | undefined, Item[]>()
  for (const item of props.model.objects) {
    const list = children.get(item.parent) ?? []
    list.push(item)
    children.set(item.parent, list)
  }
  const visit = (parent?: string, depth = 0, hidden = false) => {
    for (const item of children.get(parent) ?? []) {
      const dim = hidden || item.visible === false
      result.push({ item, depth, dim })
      if (item.kind === 'group') visit(item.id, depth + 1, dim)
    }
  }
  visit()
  return result
})
const pageSize = 128
const page = ref(0)
const lastPage = computed(() => Math.max(0, Math.ceil(rows.value.length / pageSize) - 1))
const visibleRows = computed(() => rows.value.slice(page.value * pageSize, (page.value + 1) * pageSize))
watch(lastPage, last => { page.value = Math.min(page.value, last) })
watch(() => props.id, () => {
  const index = rows.value.findIndex(row => row.item.id === props.id)
  if (index >= 0) page.value = Math.floor(index / pageSize)
}, { immediate: true })
watch(() => props.id, () => {
  tree.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })

function add(input: HTMLSelectElement) {
  const kind = input.value as Kind | Rig
  input.value = ''
  if (kind === 'model') return upload.value?.click()
  if (kind === 'minecraft' || kind === 'R6' || kind === 'R15') {
    const id = availableId(props.model, 'actor')
    const actor: Actor = {
      id, look: kind === 'minecraft' ? { kind } : { kind: 'roblox', rig: kind },
      height: 2.4, cues: [{ at: 0, play: 'idle' }], path: [{ at: 0, x: 2, z: 0 }],
    }
    emit('edit', { ...props.model, actors: [...props.model.actors, actor] }, id)
    return
  }
  const { objects } = props.model
  const id = availableId(props.model, kind)
  const item: Item = { id, kind, position: [0, 0, 0] }
  if (kind === 'light') {
    item.position = [2, 3, 2]
    item.color = '#ffdda7'
    item.intensity = 12
  } else if (kind !== 'group') {
    item.position = [(objects.length % 5 - 2) * .85, .68, 2]
    item.color = '#7f9de4'
  }
  emit('edit', { ...props.model, objects: [...objects, item] }, id)
}

// A file read that finishes after a project, layer or history change must
// never write a stale snapshot back into the new document.
let request = 0
const cancel = () => { request++; reading.value = false }
watch([() => props.model, () => props.disabled], cancel, { flush: 'sync' })
onBeforeUnmount(cancel)
async function importModel(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || full.value || props.disabled || reading.value) return
  const job = ++request
  reading.value = true
  try {
    if (file.size > 8 * 1024 * 1024) throw Error(l('El GLB supera 8 MiB.', 'GLB exceeds 8 MiB.'))
    const [api, bytes] = await Promise.all([runtime(), file.arrayBuffer()])
    if (job !== request) return
    const id = availableId(props.model, 'model')
    const item: Item = {
      id, kind: 'model', name: file.name.slice(0, 100), position: [2, 0, 0], glb: api.encodeGLB(bytes),
    }
    emit('edit', { ...props.model, objects: [...props.model.objects, item] }, id)
  } catch (error) {
    if (job === request) emit('error', l('No se pudo importar el modelo. {detail}', 'Could not import model. {detail}', {
      detail: error instanceof Error ? error.message : String(error),
    }))
  } finally { if (job === request) reading.value = false }
}
const lightsFull = computed(() => props.model.objects.filter(o => o.kind === 'light').length >= maxLights)
function visibility(item: Item) {
  const name = title(item)
  return item.visible === false ? l('Mostrar {name}', 'Show {name}', { name }) : l('Ocultar {name}', 'Hide {name}', { name })
}
</script>

<template>
  <section ref="tree" class="native-tree" :aria-label="l('Objetos 3D', '3D objects')">
    <header>
      <h2>{{ l('Objetos 3D', '3D objects') }}</h2>
      <select :aria-label="l('Añadir objeto 3D', 'Add 3D object')" :disabled="disabled || reading" @change="add($event.target as HTMLSelectElement)">
        <option value="" disabled selected>＋ {{ l('Añadir', 'Add') }}</option>
        <optgroup :label="l('Objetos', 'Objects')" :disabled="full">
          <option value="model">{{ l('Importar GLB…', 'Import GLB…') }}</option>
          <option v-for="kind in shapes" :key="kind" :value="kind" :disabled="kind === 'light' && lightsFull">{{ kindName(kind) }}</option>
        </optgroup>
        <optgroup :label="l('Actores', 'Actors')" :disabled="model.actors.length >= maxActors">
          <option value="minecraft">Minecraft</option><option value="R15">Roblox R15</option><option value="R6">Roblox R6</option>
        </optgroup>
      </select>
      <button class="icon" :disabled="disabled || reading || full" :aria-label="l('Importar GLB', 'Import GLB')"
        :title="l('Importar GLB · 8 MiB', 'Import GLB · 8 MiB')" @click="upload?.click()"><Import /></button>
      <input ref="upload" type="file" hidden accept=".glb,model/gltf-binary" @change="importModel">
    </header>
    <p v-if="reading" role="status">{{ l('Leyendo modelo…', 'Reading model…') }}</p>
    <div class="item" :class="{ chosen: id === '' }">
      <button class="pick" data-node="" :aria-pressed="id === ''" @click="emit('select', '')"><Video />{{ l('Cámara', 'Camera') }}</button>
    </div>
    <div class="item" :class="{ chosen: id === '@world' }">
      <button class="pick" data-node="@world" :aria-pressed="id === '@world'" @click="emit('select', '@world')"><Sun />{{ l('Iluminación', 'Lighting') }}</button>
    </div>
    <div v-for="actor in model.actors" :key="actor.id" class="item" :class="{ chosen: id === actor.id }">
      <button class="pick" :data-node="actor.id" :aria-pressed="id === actor.id" :title="actor.id" @click="emit('select', actor.id)">
        <User /><span>{{ actor.id }}</span><small>{{ actor.look.kind === 'minecraft' ? 'Minecraft' : actor.look.rig ?? 'R15' }}</small>
      </button>
    </div>
    <nav v-if="lastPage">
      <button :disabled="!page" :aria-label="l('Anterior', 'Previous') + ' · 3D'" @click="page--">‹</button>
      <span>{{ page * pageSize + 1 }}–{{ page * pageSize + visibleRows.length }} / {{ rows.length }}</span>
      <button :disabled="page === lastPage" :aria-label="l('Siguiente', 'Next') + ' · 3D'" @click="page++">›</button>
    </nav>
    <div v-for="{ item, depth, dim } in visibleRows" :key="item.id" class="item" :class="{ chosen: id === item.id, hidden: dim }">
      <button class="pick" :style="{ paddingLeft: 8 + Math.min(depth, 5) * 12 + 'px' }" :title="title(item)"
        :data-node="item.id" :aria-pressed="id === item.id" @click="emit('select', item.id)">
        <component :is="icons[item.kind]" /><span>{{ title(item) }}</span>
        <i v-if="item.color" class="label" :style="{ '--label': item.color }" />
      </button>
      <button class="icon" :title="visibility(item)" :aria-label="visibility(item)" :disabled="disabled"
        @click="emit('edit', replace(model, { ...item, visible: item.visible === false }))"><EyeOff v-if="item.visible === false" /><Eye v-else /></button>
    </div>
  </section>
</template>

<style scoped>
nav { display: flex; align-items: center; justify-content: space-between; font-variant-numeric: tabular-nums }
.native-tree { padding-bottom: 9px; border-bottom: 1px solid var(--line) }
header { display: flex; align-items: center; justify-content: space-between; min-height: 43px; position: sticky; top: 0; z-index: 1; background: var(--panel) }
h2 { color: var(--muted); font-size: 12px; flex: 1 }
select { max-width: 41%; border-color: transparent; background: var(--raised) }
small { margin-left: auto; color: var(--muted) }
.label { margin-left: auto }
.pick { scroll-margin-top: 46px }
.item.chosen { color: var(--accent-text); background: color-mix(in srgb, var(--accent) 12%, transparent) }
.pick:hover:enabled { background: none }
@media (max-width: 900px), (pointer: coarse) { .item .pick, .item .icon { min-height: 42px } }
</style>

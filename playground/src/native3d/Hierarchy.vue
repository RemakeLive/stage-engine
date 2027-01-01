<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Box, Circle, Cone, Cylinder, Eye, EyeOff, Folder, Lightbulb, Square, Sun, Torus, Video } from '@lucide/vue'
import { kinds, kindName, maxLights, maxObjects, replace, title, type Kind, type Item, type Model } from './model.ts'

const props = defineProps<{ model: Model; id: string; time: number; autoKey: boolean; es: boolean; disabled: boolean }>()
const emit = defineEmits<{ select: [id: string]; edit: [model: Model, select?: string]; error: [message: string] }>()
const l = (es: string, en: string) => props.es ? es : en
const icons = { box: Box, sphere: Circle, torus: Torus, cylinder: Cylinder, cone: Cone, plane: Square, group: Folder, light: Lightbulb }
const tree = ref<HTMLElement>()
const rows = computed(() => {
  const result: { item: Item; depth: number; dim: boolean }[] = []
  const visit = (parent?: string, depth = 0, hidden = false) => {
    for (const item of props.model.objects) if (item.parent === parent) {
      const dim = hidden || item.visible === false
      result.push({ item, depth, dim })
      if (item.kind === 'group') visit(item.id, depth + 1, dim)
    }
  }
  visit()
  return result
})
watch(() => props.id, () => {
  tree.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })

function add(input: HTMLSelectElement) {
  const kind = input.value as Kind
  input.value = ''
  const { objects } = props.model
  let id: string = kind, n = 1
  while (objects.some(o => o.id === id)) id = kind + '-' + (++n)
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
const lightsFull = computed(() => props.model.objects.filter(o => o.kind === 'light').length >= maxLights)
function visibility(item: Item) {
  return (item.visible === false ? l('Mostrar', 'Show') : l('Ocultar', 'Hide')) + ' ' + title(item, props.es)
}
</script>

<template>
  <section ref="tree" class="native-tree" :aria-label="l('Objetos 3D', '3D objects')">
    <header>
      <h2>{{ l('Objetos 3D', '3D objects') }}</h2>
      <select :aria-label="l('Añadir objeto 3D', 'Add 3D object')" :disabled="disabled || model.objects.length >= maxObjects" @change="add($event.target as HTMLSelectElement)">
        <option value="" disabled selected>＋ {{ l('Añadir', 'Add') }}</option>
        <option v-for="kind in kinds" :key="kind" :value="kind" :disabled="kind === 'light' && lightsFull">{{ kindName(kind, es) }}</option>
      </select>
    </header>
    <div class="item" :class="{ chosen: id === '' }">
      <button class="pick" data-node="" :aria-pressed="id === ''" @click="emit('select', '')"><Video />{{ l('Cámara', 'Camera') }}</button>
    </div>
    <div class="item" :class="{ chosen: id === '@world' }">
      <button class="pick" data-node="@world" :aria-pressed="id === '@world'" @click="emit('select', '@world')"><Sun />{{ l('Iluminación', 'Lighting') }}</button>
    </div>
    <div v-for="{ item, depth, dim } in rows" :key="item.id" class="item" :class="{ chosen: id === item.id, hidden: dim }">
      <button class="pick" :style="{ paddingLeft: 8 + Math.min(depth, 5) * 12 + 'px' }" :title="title(item, es)"
        :data-node="item.id" :aria-pressed="id === item.id" @click="emit('select', item.id)">
        <component :is="icons[item.kind]" /><span>{{ title(item, es) }}</span>
        <i v-if="item.color" class="label" :style="{ '--label': item.color }" />
      </button>
      <button class="icon" :title="visibility(item)" :aria-label="visibility(item)" :disabled="disabled"
        @click="emit('edit', replace(model, { ...item, visible: item.visible === false }))"><EyeOff v-if="item.visible === false" /><Eye v-else /></button>
    </div>
  </section>
</template>

<style scoped>
.native-tree { padding-bottom: 9px; border-bottom: 1px solid var(--line) }
header { display: flex; align-items: center; justify-content: space-between; min-height: 43px; position: sticky; top: 0; z-index: 1; background: var(--panel) }
h2 { color: var(--muted); font-size: 12px }
select { max-width: 54%; border-color: transparent; background: var(--raised) }
.label { margin-left: auto }
.pick { scroll-margin-top: 46px }
.item.chosen { color: var(--accent-text); background: color-mix(in srgb, var(--accent) 12%, transparent) }
.pick:hover:enabled { background: none }
@media (max-width: 900px), (pointer: coarse) { .item .pick, .item .icon { min-height: 42px } }
</style>

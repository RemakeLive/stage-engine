<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { groupFor, layoutKey, type Layer, type Scene } from '../../src/index.ts'
import type { Studio } from './studio.ts'
import { t } from './i18n.ts'
import Field from './Field.vue'

const { studio, scene, layer } = defineProps<{ studio: Studio; scene: Scene; layer: Layer }>()
const key = computed(() => layoutKey(studio.document.value))
const group = computed(() => scene.groups?.find(row => row.layers.includes(layer.id)))
const box = computed(() => group.value && groupFor(group.value, studio.document.value))
const local = computed(() => !!group.value?.layouts?.[key.value])
const available = computed(() => scene.layers.filter(row => row.id !== layer.id && !scene.groups?.some(item => item.layers.includes(row.id))))
const members = ref<string[]>([])
const anchors = computed<Array<[string, string]>>(() => [['start', t('Inicio')], ['center', t('Centro')], ['end', t('Final')]])
watch([() => layer.id, () => scene.id, group, studio.projectRevision], () => { members.value = [] })

function create() {
  const layers = [layer.id, ...members.value.filter(id => available.value.some(row => row.id === id))]
  if (layers.length > 1) studio.run('group_layers', { scene: scene.id, layers })
}

function change(changes: object, scoped: boolean | null = local.value) {
  const format = key.value, revision = studio.projectRevision.value
  studio.run('update_group', { scene: scene.id, group: group.value!.id, ...(scoped === null ? { reset: true } : { changes, local: scoped }) },
    () => key.value === format && revision === studio.projectRevision.value)
}
</script>

<template>
  <details v-if="group || available.length" class="group-layout">
    <summary><h3>{{ group ? t('Grupo') + ' · ' + group.id : t('Agrupar capas') }}</h3><ChevronDown /></summary>
    <template v-if="group && box">
      <div class="members">
        <button v-for="id in group.layers" :key="id" :aria-pressed="id === layer.id"
          @click="studio.run('select', { scene: scene.id, layer: id })">{{ scene.layers.find(row => row.id === id)?.name ?? id }}</button>
      </div>
      <button class="scope" @click="change({}, local ? null : true)">{{ local ? t('Restablecer grupo en este formato') : t('Ajustar grupo solo en este formato') }}</button>
      <Field type="select" :label="t('Distribución')" :options="[['free', t('Libre')], ['row', t('Horizontal')], ['column', t('Vertical')]]" :value="box.flow ?? 'free'" @change="change({ flow: $event })" />
      <template v-if="box.flow && box.flow !== 'free'">
        <div class="grid">
          <Field type="number" :label="t('Separación')" :min="0" :value="box.gap" placeholder="0" @change="change({ gap: $event })" />
          <Field type="number" :label="t('Relleno')" :min="0" :value="box.padding" placeholder="0" @change="change({ padding: $event })" />
        </div>
        <Field type="select" :label="t('Alineación')" :options="anchors" :value="box.align ?? 'start'" @change="change({ align: $event })" />
        <Field type="checkbox" :label="t('Invertir orden')" :value="box.reverse" @change="change({ reverse: !!$event })" />
      </template>
      <div class="grid">
        <Field type="select" :label="t('Anclaje X')" :options="anchors" :value="box.anchorX ?? 'start'" @change="change({ anchorX: $event })" />
        <Field type="select" :label="t('Anclaje Y')" :options="anchors" :value="box.anchorY ?? 'start'" @change="change({ anchorY: $event })" />
        <Field type="number" :label="t('Grupo X')" :value="box.x" placeholder="0" @change="change({ x: $event })" />
        <Field type="number" :label="t('Grupo Y')" :value="box.y" placeholder="0" @change="change({ y: $event })" />
        <Field type="number" :label="t('Escala del grupo')" :min=".01" :max="100" :step=".05" :value="box.scale" placeholder="1" @change="change({ scale: $event })" />
        <Field type="number" :label="t('Giro del grupo')" :value="box.rotate" placeholder="0" @change="change({ rotate: $event })" />
      </div>
      <button @click="studio.run('ungroup_layers', { scene: scene.id, group: group.id })">{{ t('Desagrupar') }}</button>
    </template>
    <template v-else>
      <div class="choices">
        <label v-for="item in available" :key="item.id">
          <input type="checkbox" v-model="members" :value="item.id">{{ item.name ?? item.id }}
        </label>
      </div>
      <button :disabled="!members.length" @click="create">{{ t('Crear grupo') }}</button>
    </template>
  </details>
</template>

<style scoped>
.choices { display: grid; max-height: 160px; overflow: auto; margin-bottom: 8px }
.choices label { display: flex; align-items: center; gap: 6px; min-height: 28px; overflow-wrap: anywhere }
.members { display: flex; flex-wrap: wrap; gap: 4px }
.members button { max-width: 100%; overflow: hidden }
.members button[aria-pressed=true] { color: var(--accent-text) }
.scope { margin: 8px 0 }
</style>

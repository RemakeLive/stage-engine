<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { FileCode2, Link, RotateCcw, Unlink } from '@lucide/vue'
import { controlOverride, isBinding, resolveProps } from '../../src/core/data.ts'
import type { Layer, PropertyControl } from '../../src/index.ts'
import type { Studio } from './studio.ts'
import Field from './Field.vue'
import { t } from './i18n.ts'

const { studio, scene, layer, controls } = defineProps<{
  studio: Studio
  scene: string
  layer: Layer
  controls: Record<string, PropertyControl>
}>()

const emit = defineEmits<{ declaration: [name: string] }>()

const groups = computed(() => {
  const byGroup = new Map<string, string[]>()
  for (const [name, control] of Object.entries(controls)) {
    const group = control.group ?? ''
    if (!byGroup.has(group)) byGroup.set(group, [])
    byGroup.get(group)!.push(name)
  }
  return [...byGroup].map(([group, names]) => ({
    group, fields: names.map(name => {
      const control = controls[name]!
      const prop = layer.props?.[name]
      const link = isBinding(prop) ? prop : undefined
      const value = (link ? link.default : prop) ?? control.default
      const label = control.label ?? name
      const modified = link ? link.default !== undefined : prop !== undefined
      return { name, label, control, link, value: value as number | string | boolean, modified }
    }),
  }))
})
const effective = computed(() => resolveProps(layer.props, studio.sampleFor(scene), controls))
const target = () => ({ scene, layer: layer.id })
function updateLink(name: string, prop: object | string | number | boolean | null) {
  studio.run('update_layer', { ...target(), changes: { props: { [name]: prop } } })
}

let previewing = false
const reset = ref(0)
function preview(name: string, value: number | string) {
  previewing = true
  const prop = controlOverride(layer.props?.[name], value)
  studio.previewProps(scene, layer.id, { ...layer.props, [name]: prop })
}
function cancel() {
  if (!previewing) return
  previewing = false
  reset.value++
  const current = studio.document.value.scenes.find(item => item.id === scene)?.layers.find(item => item.id === layer.id)
  if (current) studio.previewProps(scene, layer.id, current.props ?? {})
}
onBeforeUnmount(cancel)
watch(() => studio.document.value, cancel, { flush: 'sync' })
async function set(name: string, value: string | number | boolean | null) {
  const revision = studio.projectRevision.value
  previewing = false
  const object = controls[name]?.object
  const accepted = await studio.run('set_control', { ...target(), name, value, ...(object && { object }) }, revision)
  if (!accepted && studio.projectRevision.value === revision) {
    reset.value++
    studio.previewProps(scene, layer.id, layer.props ?? {})
  }
}
</script>

<template>
  <div v-for="{ group, fields } in groups" :key="group" class="controls">
    <h4 v-if="group">{{ group }}</h4>
    <div v-for="{ name, label, control, link, value, modified } in fields" :key="name" :data-property="name" class="control" @pointercancel="cancel">
      <header>
        <b>{{ label }}<template v-if="control.type === 'number' && control.unit"> · {{ control.unit }}</template></b>
        <small>{{ t(modified ? 'Modificado' : 'Heredado') }}</small>
        <button class="icon" :title="t('Ver declaración de {name}', { name })" :aria-label="t('Ver declaración de {name}', { name })" @click="emit('declaration', name)">
          <FileCode2 />
        </button>
        <button class="icon" :aria-pressed="!!link" :aria-label="t(link ? 'Usar un valor fijo en {name}' : 'Enlazar {name}', { name: label })"
          @click="updateLink(name, link ? (link.default ?? null) : { $from: name, ...(modified && { default: value }) })">
          <Unlink v-if="link" /><Link v-else />
        </button>
        <button class="icon" :disabled="!modified" :aria-label="t('Restablecer {name}', { name: label })" :title="t('Restablecer {name}', { name: label })" @click="set(name, null)">
          <RotateCcw />
        </button>
      </header>
      <template v-if="link">
        <Field :label="t('{name}: dato de la señal', { name: label })" :value="link.$from" @change="$event && updateLink(name, { ...link, $from: $event })" />
        <small>{{ t('Valor activo') }} · {{ effective[name] }}</small>
      </template>
      <span v-if="link" class="fallback">{{ t('Si falta') }}</span>
      <Field v-if="control.type === 'number'" :key="reset" class="value" :label="link ? t('Si falta') : label"
        :type="control.min !== undefined && control.max !== undefined ? 'slider' : 'number'"
        :min="control.min" :max="control.max" :step="control.step"
        :value="value" @input="preview(name, $event)" @change="set(name, $event)" />
      <Field v-else :key="reset" class="value" :label="link ? t('Si falta') : label" :value="value"
        :type="control.type === 'boolean' ? 'checkbox' : control.type === 'option' ? 'select' : 'color'"
        :options="control.type === 'option' ? control.options : undefined"
        @input="preview(name, $event)" @change="set(name, control.type === 'boolean' ? !!$event : $event)" />
    </div>
  </div>
</template>

<style scoped>
.controls, .control { display: grid; min-width: 0; gap: 8px }
.controls h4 { margin: 0; color: var(--accent-text); font-size: 12px }
.control { gap: 4px }
.control header { display: flex; gap: 5px; align-items: center }
.control header b { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.control .icon { width: 26px; min-height: 28px }
.control .icon svg { width: 14px }
.control :deep(.field.value > span:first-child) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
.control :deep(.field.slider) { grid-template-columns: minmax(0, 1fr) 64px }
.control :deep(.field.checkbox) { justify-content: start }
</style>

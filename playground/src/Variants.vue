<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import type { Layer } from '../../src/index.ts'
import { variantFor } from '../../src/core/variants.ts'
import type { Studio } from './studio.ts'
import Field from './Field.vue'
import { t } from './i18n.ts'

const { studio, scene, layer } = defineProps<{ studio: Studio; scene: string; layer: Layer }>()
const presets = computed(() => studio.document.value.variants?.filter(row => row.component === layer.component) ?? [])
const link = computed(() => typeof layer.variant === 'object' ? layer.variant : undefined)
const fallback = computed(() => typeof layer.variant === 'string' ? layer.variant : link.value?.default)
const active = computed(() => variantFor(presets.value, layer, studio.sampleFor(scene)))
const id = ref('')
const options = computed<Array<[string, string]>>(() => [['', t('Sin variante')], ...presets.value.map((row): [string, string] => [row.id, row.id])])

function choose(value: string | null, path: string | null | undefined) {
  const variant = path ? { $from: path, ...(value && { default: value }) } : value
  studio.run('update_layer', { scene, layer: layer.id, changes: { variant } }, studio.projectRevision.value)
}
async function save() {
  const requested = id.value
  if (await studio.run('save_variant', { scene, layer: layer.id, id: requested }, studio.projectRevision.value) && id.value === requested) id.value = ''
}
</script>

<template>
  <details class="variants">
    <summary><h3>{{ t('Variantes') }}<template v-if="active"> · {{ active.id }}</template></h3><ChevronDown /></summary>
    <template v-if="presets.length || link">
      <Field :label="link ? t('Variante de reserva') : t('Variante')" type="select" :value="fallback" :options="options" @change="choose($event, link?.$from)" />
      <Field :label="t('Variante desde la señal')" :value="link?.$from" placeholder="event.style" @change="choose(fallback ?? null, $event)" />
      <p class="hint">{{ t('Los controles modificados y los enlaces tienen prioridad.') }}</p>
    </template>
    <form @submit.prevent="save">
      <input required pattern="[a-zA-Z][a-zA-Z0-9_\-]{0,63}" v-model="id" :placeholder="t('Id de variante')" :aria-label="t('Id de variante')">
      <button :disabled="!id">{{ t('Guardar y aplicar') }}</button>
    </form>
    <p class="hint">{{ t('Guarda los controles como base reutilizable. Los enlaces se conservan.') }}</p>
  </details>
</template>

<style scoped>
form { display: flex; gap: 6px }
input { min-width: 0; flex: 1 }
button { padding-inline: 8px }
</style>

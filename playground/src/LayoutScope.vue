<script setup lang="ts">
import { computed } from 'vue'
import { RotateCcw, Unlink, X } from '@lucide/vue'
import { layoutKey, type Layer, type LayerLayout } from '../../src/index.ts'
import { t } from './i18n.ts'
import type { Studio } from './studio.ts'

const { studio, layer } = defineProps<{ studio: Studio; layer: Layer }>()
const { document, selection, run } = studio
const key = computed(() => layoutKey(document.value))
const size = computed(() => key.value.replace('x', ' × '))
const local = computed(() => layer.layouts?.[key.value])
const labels = computed<Record<keyof LayerLayout, string>>(() => ({
  fitContent: t('Ajustar al contenido'), stackX: t('Pila X'), stackY: t('Pila Y'), x: 'X', y: 'Y', width: t('Ancho'), height: t('Alto'), scale: t('Escala'), rotate: t('Rotación'),
  opacity: t('Opacidad'), justify: t('Contenido horizontal'), align: t('Contenido vertical'),
}))
const fields = computed(() => Object.keys(local.value ?? {}) as (keyof LayerLayout)[])

function edit(options: object) {
  const format = key.value, revision = studio.projectRevision.value
  run('set_layer_layout', { scene: selection.scene, layer: layer.id, ...options },
    () => key.value === format && studio.projectRevision.value === revision)
}
</script>

<template>
  <div class="layout-scope">
    <div class="mode">
      <span :class="{ local }">{{ local ? t('Solo {size}', { size }) : t('Base compartida') }}</span>
      <button v-if="local" @click="edit({ reset: true })" :title="t('Restablecer la disposición de este formato')">
        <RotateCcw />{{ t('Restablecer') }}
      </button>
      <button v-else @click="edit({})" :title="t('Editar la posición solo para este formato')">
        <Unlink />{{ t('Ajustar {size}', { size }) }}
      </button>
    </div>
    <div v-if="fields.length" class="overrides">
      <small>{{ t('Ajustes locales') }}</small>
      <button v-for="name in fields" :key="name" :title="t('Heredar {name}', { name: labels[name] })"
        :aria-label="t('Heredar {name}', { name: labels[name] })" @click="edit({ changes: { [name]: null } })">
        {{ labels[name] }}<X />
      </button>
    </div>
    <small v-else-if="local">{{ t('Todos los valores se heredan de la base.') }}</small>
  </div>
</template>

<style scoped>
.layout-scope { display: grid; gap: 6px; margin-block: 2px 8px }
.mode, .overrides { display: flex; flex-wrap: wrap; align-items: center; gap: 5px }
.mode { justify-content: space-between; font-size: 12px; color: var(--muted) }
.mode button { color: var(--text); padding: 0 8px; gap: 5px; min-height: 26px }
.mode svg { width: 13px; height: 13px }
.mode .local { color: var(--accent-text); font-weight: 600 }
.overrides button { padding: 0 6px; font-size: 12px; min-height: 23px; gap: 4px }
.overrides svg { width: 12px; height: 12px; color: var(--muted) }
</style>

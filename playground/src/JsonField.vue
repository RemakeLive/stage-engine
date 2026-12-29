<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { Json } from '../../src/index.ts'
import { t } from './i18n.ts'

const props = defineProps<{ label: string; value: unknown }>()
const emit = defineEmits<{ change: [value: Json] }>()
const stored = computed(() => JSON.stringify(props.value))
const draft = ref(stored.value)
const invalid = ref(false)
const description = useId()
const boolean = computed(() => typeof props.value === 'boolean')
const error = computed(() => {
  if (boolean.value) return t('Introduce true o false.')
  return Array.isArray(props.value) ? t('Introduce una lista JSON válida.') : t('Introduce un objeto JSON válido.')
})

watch(stored, text => {
  draft.value = text
  invalid.value = false
})

function save() {
  let next: Json | undefined
  try {
    next = JSON.parse(draft.value)
  } catch {
    // A syntax error leaves the draft available for correction.
  }
  invalid.value = next === null || typeof next !== typeof props.value || Array.isArray(next) !== Array.isArray(props.value)
  if (!invalid.value && next !== undefined) emit('change', next)
}
</script>

<template>
  <label class="field">
    <span>{{ label }}</span>
    <input v-if="boolean" v-model="draft" :aria-label="label" :aria-invalid="invalid || undefined" :aria-describedby="invalid ? description : undefined" spellcheck="false" @change="save" @keydown.enter="($event.target as HTMLInputElement).blur()">
    <textarea v-else v-model="draft" :aria-label="label" :aria-invalid="invalid || undefined" :aria-describedby="invalid ? description : undefined" rows="3" spellcheck="false" @change="save" />
    <small :id="description" aria-live="polite">{{ invalid ? error : '' }}</small>
  </label>
</template>

<style scoped>
[aria-invalid=true] { border-color: var(--accent-text) }
small:empty { position: absolute }
</style>

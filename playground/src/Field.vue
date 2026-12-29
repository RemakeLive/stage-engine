<script setup lang="ts">
import { ChevronsUpDown } from '@lucide/vue'
import { t } from './i18n.ts'
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  label: string
  value?: string | number | boolean | null
  type?: 'text' | 'number' | 'select' | 'checkbox' | 'area' | 'color' | 'slider'
  options?: Array<string | [value: string, label: string]>
  list?: readonly string[]
  placeholder?: string | number
  step?: number
  min?: number
  max?: number
  unit?: string
}>()
/** An empty field sends `null`, which removes the property. `input` follows a slider while it moves. */
const emit = defineEmits<{ change: [value: any]; input: [value: number] }>()
const id = `list-${Math.random().toString(36).slice(2)}`
const live = ref<number>()
watch(() => props.value, () => { live.value = undefined })
const number = computed(() => live.value ?? Number(props.value ?? props.placeholder ?? 0))
const filled = computed(() => `${Math.min(100, Math.max(0, ((number.value - (props.min ?? 0)) / ((props.max ?? 1) - (props.min ?? 0))) * 100))}%`)
const hex = computed(() => {
  const value = String(props.value ?? '')
  if (/^#[\da-f]{3}$/i.test(value)) return `#${[...value.slice(1)].map(digit => digit + digit).join('')}`
  return /^#[\da-f]{6}/i.test(value) ? value.slice(0, 7) : '#000000'
})

// Scrub through a number without adding an undo entry for every pointer event.
let drag: { id: number; y: number; start: number } | undefined
function begin(event: PointerEvent) {
  if (drag || !event.isPrimary || event.button !== 0) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, y: event.clientY, start: Number.isFinite(number.value) ? number.value : 0 }
}
function scrub(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const delta = Math.round((drag.y - event.clientY) / 4)
  const next = drag.start + delta * (props.step ?? 1) * (event.shiftKey ? 10 : 1)
  live.value = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, Number(next.toFixed(6))))
  emit('input', live.value)
}
function finish(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  if (live.value !== undefined && live.value !== drag.start) {
    if (event.type === 'pointerup') emit('change', live.value)
    else emit('input', drag.start)
  }
  drag = undefined
  live.value = undefined
}

function change(event: Event) {
  const input = event.target as HTMLInputElement
  if (props.type === 'checkbox') emit('change', input.checked || null)
  else if (input.value === '') emit('change', null)
  else emit('change', props.type === 'number' || props.type === 'slider' ? Number(input.value) : input.value)
}
function slide(event: Event) {
  live.value = Number((event.target as HTMLInputElement).value)
  emit('input', live.value)
}
</script>

<template>
  <label class="field" :class="type">
    <span :title="label">{{ label }}</span>
    <select v-if="type === 'select'" :value="value ?? ''" @change="change">
      <option v-for="option in options" :key="typeof option === 'string' ? option : option[0]" :value="typeof option === 'string' ? option : option[0]">{{ typeof option === 'string' ? option : option[1] }}</option>
    </select>
    <textarea v-else-if="type === 'area'" :value="String(value ?? '')" :placeholder="String(placeholder ?? '')" rows="3" spellcheck="false" @change="change" />
    <input v-else-if="type === 'checkbox'" type="checkbox" :checked="!!value" @change="change">
    <template v-else-if="type === 'slider'">
      <input type="range" tabindex="-1" aria-hidden="true" :value="number" :min="min" :max="max" :step="step ?? 0.01" :style="{ '--filled': filled }" @input="slide" @change="change">
      <input type="number" :value="live ?? value ?? ''" :placeholder="String(placeholder ?? '')" :step="step ?? 'any'" @change="change" @keydown.enter="($event.target as HTMLInputElement).blur()">
    </template>
    <span v-else class="box">
      <input v-if="type === 'color'" type="color" tabindex="-1" :aria-label="t('Elegir {name}', { name: label })" :value="hex" @change="change">
      <input :type="type === 'number' ? 'number' : 'text'" :value="live ?? value ?? ''" :placeholder="String(placeholder ?? '')" :step="step ?? 'any'" :min="min" :max="max" :list="list && id" spellcheck="false" autocomplete="off" @change="change" @keydown.enter="($event.target as HTMLInputElement).blur()">
      <small v-if="unit">{{ unit }}</small>
      <i v-if="type === 'number'" class="scrub" aria-hidden="true" :title="t('Arrastra para ajustar el valor')"
        @pointerdown="begin" @pointermove="scrub" @pointerup="finish" @lostpointercapture="finish" @pointercancel="finish"><ChevronsUpDown /></i>
    </span>
    <datalist v-if="list" :id="id"><option v-for="item in list" :key="item" :value="item" /></datalist>
  </label>
</template>

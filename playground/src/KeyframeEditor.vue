<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Copy, Plus, Trash2, X } from '@lucide/vue'
import { DEFAULT_MOTION_EASING } from '../../src/index.ts'
import type { Studio } from './studio.ts'
import SegmentCurve from './SegmentCurve.vue'
import { fromText, toText } from './json.ts'
import { useKeyframes } from './keyframes.ts'
import { t, formatNumber } from './i18n.ts'

const { studio } = defineProps<{ studio: Studio }>()
const { keyframe } = studio
const { active, point, motion, time, offset, now, read, fixed, insert, editPoint, duplicate, remove } = useKeyframes(studio)
const root = ref<HTMLElement>()
const index = computed(() => keyframe.value?.index ?? 0)
const sample = computed(() => active.value && now.value != null ? read(now.value, active.value.key) : undefined)
const progress = computed(() => {
  const from = active.value?.points[index.value - 1]?.offset
  if (from == null || !sample.value || !point.value || from === point.value.offset) return -1
  return (sample.value.offset - from) / (point.value.offset - from)
})
const ms = (position: number) => +time(position).toFixed(4)
function retime(input: HTMLInputElement) {
  if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
    input.value = String(ms(point.value!.offset))
    return
  }
  const value = input.valueAsNumber
  editPoint(() => ({ offset: offset(value) }))
}
function setValue(text: string) {
  const value = /^[+-]?\.\d+$/.test(text.trim()) ? Number(text) : fromText(text)
  editPoint(() => ({ value: typeof value === 'number' || typeof value === 'string' ? value : text }))
}
function setEase(edit: string | undefined | ((ease: string) => string)) {
  editPoint(current => ({
    ease: typeof edit === 'function' ? edit(current.ease ?? motion.value?.ease ?? DEFAULT_MOTION_EASING) : edit,
  }))
}
function close() { keyframe.value = undefined }
watch([root, keyframe], () => root.value?.scrollIntoView({ block: 'nearest' }), { flush: 'post' })
</script>

<template>
  <div v-if="point && active && motion" ref="root" class="keyframe-editor">
    <div class="actions">
      <strong>{{ active.key }} · {{ index + 1 }}/{{ active.points.length }}</strong>
      <button class="icon" :disabled="fixed || now == null" :aria-label="t('Añadir en el cabezal')" :title="t('Añadir en el cabezal')" @click="insert(active.key)"><Plus /></button>
      <button class="icon" :disabled="fixed" :aria-label="t('Duplicar fotograma')" :title="t('Duplicar fotograma')" @click="duplicate(active.key, index)"><Copy /></button>
      <button class="icon" :disabled="fixed || active.points.length <= 2" :aria-label="t('Eliminar fotograma')" :title="t('Eliminar fotograma')" @click="remove(active.key, index)"><Trash2 /></button>
      <button class="icon" :aria-label="t('Cerrar')" :title="t('Volver a la curva del movimiento')" @click="close"><X /></button>
    </div>
    <div class="fields">
      <label>{{ t('Tiempo (ms)') }}
        <input type="number" step="any" :value="ms(point.offset)" :disabled="fixed"
          :min="ms(active.points[index - 1]?.offset ?? 0)" :max="ms(active.points[index + 1]?.offset ?? 1)"
          @change="retime($event.target as HTMLInputElement)" @keydown.enter="($event.target as HTMLInputElement).blur()">
      </label>
      <label>{{ t('Valor del fotograma') }}
        <input :disabled="fixed" :value="toText(point.value)" @change="setValue(($event.target as HTMLInputElement).value)" @keydown.enter="($event.target as HTMLInputElement).blur()">
      </label>
    </div>
    <SegmentCurve v-if="index > 0" :key="active.key + index" :fixed="fixed" :progress="progress" :overridden="point.ease !== undefined"
      :ease="point.ease ?? motion.ease ?? DEFAULT_MOTION_EASING" @change="setEase" />
    <small v-else>{{ t('Selecciona el final de un tramo para editar su curva.') }}</small>
    <output v-if="sample">{{ t('Cabezal') }} · {{ typeof sample.value === 'number' ? formatNumber(sample.value, { maximumFractionDigits: 4 }) : sample.value }}</output>
  </div>
</template>

<style scoped>
.keyframe-editor { display: grid; gap: 10px; border-bottom: 1px solid var(--line); padding-bottom: 10px }
.actions { display: flex; align-items: center; gap: 2px }
.actions strong { flex: 1; color: var(--accent-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.fields { display: grid; grid-template-columns: 2fr 3fr; gap: 6px }
.fields label { font-size: 12px; color: var(--muted); min-width: 0 }
.fields input { display: block; width: 100%; margin-top: 3px; color: var(--text) }
output { overflow: hidden; text-overflow: ellipsis; font: 11px 'JetBrains Mono Variable', monospace }
</style>

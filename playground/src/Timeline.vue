<script setup lang="ts">
import { t } from './i18n.ts'
import { computed, ref } from 'vue'
import { exitLength, motionLength, type Layer, type Motion } from '../../src/index.ts'
import { labelOf } from './colors.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const { document, selection, run, state, locked } = studio
const tracks = ref<HTMLElement>()
const drag = ref<{ layer: string; motion: number | null; edge: 'move' | 'start' | 'end'; delta: number }>()

const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const length = computed(() => {
  if (!scene.value) return 0
  if (scene.value.duration) return scene.value.duration
  const ends = scene.value.layers.map(layer => (layer.end ?? (layer.start ?? 0) + Math.max(0, ...(layer.motions ?? []).map(motion => (motion.repeat === 'infinite' ? motion.duration : motionLength(motion))))))
  return Math.max(3000, ...ends) + 500
})
const now = computed(() => {
  const active = state.value?.active.findLast(item => item.scene === scene.value?.id)
  return active ? Math.min(active.time, length.value) : null
})
const marks = computed(() => {
  const step = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000].find(value => length.value / value <= 10) ?? 120000
  return Array.from({ length: Math.floor(length.value / step) + 1 }, (_, i) => i * step)
})
const percent = (time: number) => `${(time / length.value) * 100}%`

const bounds = (layer: Layer) => {
  let start = layer.start ?? 0
  let end = Math.min(layer.end ?? length.value, length.value)
  if (drag.value?.layer === layer.id && drag.value.motion === null) {
    if (drag.value.edge !== 'end') start = Math.max(0, start + drag.value.delta)
    if (drag.value.edge !== 'start') end += drag.value.delta
  }
  return { start, end }
}

function motionBounds(layer: Layer, motion: Motion, index: number) {
  const { start, end } = bounds(layer)
  const moving = drag.value?.layer === layer.id && drag.value.motion === index ? drag.value : undefined
  const delay = (motion.delay ?? 0) + (moving?.edge === 'move' ? moving.delta : 0)
  const span = (motion.repeat === 'infinite' ? end - start - delay : motionLength(motion) - (motion.delay ?? 0)) + (moving?.edge === 'end' ? moving.delta : 0)
  const from = (motion.at === 'end' ? end - exitLength(layer) : start) + Math.max(0, delay)
  return { left: percent(from), width: percent(Math.max(20, span)) }
}

function grab(event: PointerEvent, layer: Layer, motion: number | null, edge: 'move' | 'start' | 'end') {
  if (event.button) return
  const origin = event.clientX
  const fixed = locked.has(`${selection.scene}/${layer.id}`)
  const scale = length.value / tracks.value!.clientWidth
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  const move = ({ clientX }: PointerEvent) => {
    if (!fixed && (drag.value || Math.abs(clientX - origin) > 3)) drag.value = { layer: layer.id, motion, edge, delta: Math.round(((clientX - origin) * scale) / 50) * 50 }
  }
  const finish = async () => {
    target.removeEventListener('pointermove', move)
    const place = { scene: scene.value!.id, layer: layer.id }
    const { delta = 0 } = drag.value ?? {}
    if (!drag.value) await run('select', { ...place, ...(motion !== null && { motion }) })
    else if (delta && motion !== null) {
      const row = layer.motions![motion]!
      await run('update_motion', { ...place, index: motion, changes: edge === 'move' ? { delay: Math.max(0, (row.delay ?? 0) + delta) } : { duration: Math.max(50, row.duration + delta) } })
    } else if (delta) {
      const { start, end } = bounds(layer)
      const kept = layer.end === undefined && edge !== 'end'
      await run('update_layer', { ...place, changes: { ...(edge !== 'end' && { start }), ...(!kept && edge !== 'start' && { end: Math.max(start + 50, end) }) } })
    }
    drag.value = undefined
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('lostpointercapture', finish, { once: true })
}

function seek(event: PointerEvent) {
  const target = event.currentTarget as HTMLElement
  const { left, width } = target.getBoundingClientRect()
  const go = ({ clientX }: PointerEvent) => run('seek', { scene: scene.value!.id, time: Math.round(Math.min(1, Math.max(0, (clientX - left) / width)) * length.value) })
  target.setPointerCapture(event.pointerId)
  go(event)
  target.addEventListener('pointermove', go)
  target.addEventListener('lostpointercapture', () => target.removeEventListener('pointermove', go), { once: true })
}
const rowHeight = (layer: Layer) => (selection.layer === layer.id ? 34 + (layer.motions?.length ?? 0) * 22 : 34)
const targetOf = (motion: Motion) => motion.target ?? t('capa')
</script>

<template>
  <section v-if="scene" class="timeline" :aria-label="t('Línea de tiempo')">
    <div class="names">
      <div class="ruler">{{ now === null ? t('Cerrada') : `${(now / 1000).toFixed(2)} s` }}</div>
      <button v-for="layer in [...scene.layers].reverse()" :key="layer.id" :aria-pressed="selection.layer === layer.id" :style="{ height: `${rowHeight(layer)}px`, '--label': labelOf(scene, layer.id) }" @click="run('select', { scene: scene.id, layer: layer.id })"><i class="label" />{{ layer.name ?? layer.id }}</button>
    </div>
    <div ref="tracks" class="tracks">
      <div class="ruler seekable" :aria-label="t('Mover el cabezal')" @pointerdown="seek($event)"><span v-for="mark in marks" :key="mark" :style="{ left: percent(mark) }">{{ mark / 1000 }}</span></div>
      <div v-for="layer in [...scene.layers].reverse()" :key="layer.id" class="track" :class="{ chosen: selection.layer === layer.id }" :style="{ height: `${rowHeight(layer)}px`, '--label': labelOf(scene, layer.id) }">
        <div class="clip" :class="{ hidden: layer.hidden }" :data-bar="layer.id" :style="{ left: percent(bounds(layer).start), width: percent(bounds(layer).end - bounds(layer).start) }" @pointerdown="grab($event, layer, null, 'move')">
          <span>{{ layer.name ?? layer.id }}</span>
          <i class="edge" @pointerdown.stop="grab($event, layer, null, 'start')" /><i class="edge end" @pointerdown.stop="grab($event, layer, null, 'end')" />
        </div>
        <div v-for="(motion, i) in layer.motions" :key="i" class="motion" :class="{ selected: selection.layer === layer.id && selection.motion === i, exit: motion.at === 'end', step: typeof motion.at === 'number' }" :style="{ ...(selection.layer === layer.id && { top: `${32 + i * 22}px` }), ...motionBounds(layer, motion, i) }" :title="`${targetOf(motion)}: ${Object.keys(motion.properties).join(', ')}`" @pointerdown="grab($event, layer, i, 'move')">
          <template v-if="selection.layer === layer.id"><span>{{ typeof motion.at === 'number' ? `${motion.at} · ` : '' }}{{ targetOf(motion) }} <small>{{ Object.keys(motion.properties).join(', ') }}</small></span><i class="edge end" @pointerdown.stop="grab($event, layer, i, 'end')" /></template>
        </div>
      </div>
      <div v-if="now !== null" class="head" :style="{ left: percent(now) }" />
    </div>
  </section>
  <p v-else class="hint">{{ t('Selecciona una escena para ver sus tiempos.') }}</p>
</template>

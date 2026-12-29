<script setup lang="ts">
import {
  Activity, AlignStartVertical, ArrowLeftToLine, ChevronsRightLeft, ChevronUp, Copy,
  Download, Gauge, Magnet, PanelLeftClose, PanelTop, Pause, Play, Repeat2, RotateCw, Shuffle,
  SkipBack, SlidersHorizontal, Send, X,
} from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { Studio } from './studio.ts'
import MotionParameters from './MotionParameters.vue'
import MotionSequence from './MotionSequence.vue'
import { t } from './i18n.ts'

const { studio, guides } = defineProps<{ studio: Studio; guides: boolean }>()
const emit = defineEmits<{ design: []; code: []; export: []; standard: []; guides: [] }>()
const collapsed = defineModel<boolean>('collapsed', { required: true })
const side = defineModel<boolean>('side', { required: true })
const snap = defineModel<boolean>('snap', { required: true })
const { document, selection, state, run } = studio
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const layers = computed(() => scene.value?.layers ?? [])
const active = computed(() => state.value?.active.findLast(row => row.scene === selection.scene))
const duration = computed(() => scene.value?.duration ?? 0)
const time = computed(() => Math.round(active.value?.time ?? 0))
const playing = computed(() => state.value?.playing && !state.value.ended)
const zoom = ref(1)
const loop = ref(true)
const start = ref(0)
const end = ref<number>()
const input = ref<string>()
const range = computed(() => start.value + ' – ' + (end.value ?? duration.value) + ' ms')
const seek = (ms: number) => run('seek', { scene: selection.scene, time: Math.max(0, duration.value ? Math.min(duration.value, ms) : ms) })
function setTime(value: string) {
  input.value = undefined
  if (value && Number.isFinite(Number(value))) seek(Math.round(Number(value)))
}
watch([studio.projectRevision, () => selection.scene, duration], () => {
  start.value = 0
  end.value = undefined
  input.value = undefined
  zoom.value = 1
})
let returning = false
watch([time, playing, loop, start, end, active], async () => {
  if (!state.value?.playing || returning || !loop.value || !duration.value || studio.loading.value) return
  if (active.value && time.value >= start.value && time.value < (end.value ?? duration.value)) return
  returning = true
  if (!await seek(start.value)) loop.value = false
  returning = false
})
async function toggle() {
  if (playing.value) return run('pause')
  const limit = end.value ?? scene.value?.duration
  if (!active.value || (limit != null && time.value >= limit)) await seek(start.value)
  await run('play')
}
async function openScene(id: string) {
  await run('pause')
  if (!await run('select', { scene: id })) return
  const row = scene.value?.layers.find(layer => layer.motions?.length)
  if (row) await run('select', { scene: id, layer: row.id, motion: 0 })
  await run('preview_scene', { scene: id })
}
function shuffle() {
  const others = document.value.scenes.filter(row => row.id !== selection.scene)
  const next = others[Math.floor(Math.random() * others.length)]
  if (next) openScene(next.id)
}
async function select(layer: string, motion?: number) {
  await run('select', { scene: selection.scene, layer, ...(motion !== undefined && { motion }) })
  side.value = true
  if (motion === undefined) emit('design')
}
const place = computed(() => ({ scene: selection.scene, layer: selection.layer }))
const motions = computed(() => layers.value.flatMap(layer => (layer.motions ?? []).map((motion, index) => ({
  layer: layer.id, index, label: [layer.name ?? layer.id, motion.target, Object.keys(motion.properties).join(', ')].filter(Boolean).join(' · '),
}))))
</script>

<template>
  <aside class="motion-list left">
    <header>
      <button title="Shuffle timeline" :disabled="document.scenes.length < 2" @click="shuffle"><Shuffle /></button>
      <button title="Standard workspace" @click="emit('standard')"><ArrowLeftToLine /></button>
      <button title="Duplicate selected layer" :disabled="!selection.layer" @click="run('duplicate_layer', place)"><Copy /></button>
      <strong>Editor</strong>
      <button title="Selection handles" :aria-pressed="guides" @click="emit('guides')"><i /></button>
      <button title="Design" @click="emit('design')"><Send /></button>
      <button title="Inspector" :aria-expanded="side" @click="side = !side"><SlidersHorizontal /></button>
      <button title="Open component code" @click="emit('code')"><Activity /></button>
    </header>
    <div class="groups">
      <details>
        <summary>Setters<ChevronUp /></summary>
        <button v-for="layer in layers" :key="layer.id" @click="select(layer.id)"><AlignStartVertical /><span>{{ layer.name ?? layer.id }}</span></button>
      </details>
      <details>
        <summary>Animations<ChevronUp /></summary>
        <button v-for="item in motions" :key="item.layer + '/' + item.index" :title="item.label" @click="select(item.layer, item.index)">
          <Activity /><span>{{ item.label }}</span>
        </button>
      </details>
      <details open>
        <summary>Timelines<ChevronUp /></summary>
        <button v-for="row in document.scenes" :key="row.id" :aria-current="selection.scene === row.id" @click="openScene(row.id)">
          <svg viewBox="0 0 14 14"><path d="M1 4h7 M5 7h7 M2 10h7" stroke="currentColor" /></svg><span>{{ row.name ?? row.id }}</span>
        </button>
      </details>
    </div>
  </aside>
  <aside v-if="side" class="side"><MotionParameters :studio="studio" @close="side = false" @design="emit('design')" /></aside>
  <section class="dock motion-dock">
    <div class="sequence-tools">
      <div class="panes">
        <button :title="t(collapsed ? 'Mostrar panel inferior' : 'Ocultar panel inferior')" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><PanelTop v-if="collapsed" /><X v-else /></button>
        <button :title="t('Exportar HTML')" @click="emit('export')"><Download /></button>
        <button title="Toggle inspector" @click="side = !side"><PanelLeftClose /></button>
        <button title="Toggle selection handles" :aria-pressed="guides" @click="emit('guides')"><PanelTop /></button>
      </div>
      <div class="transport-strip">
        <div>
          <button title="Go to start" @click="seek(start)"><SkipBack /></button>
          <button :aria-label="t(playing ? 'Pausar' : 'Reproducir')" @click="toggle"><Pause v-if="playing" /><Play v-else /></button>
          <button title="Restart" @click="seek(start).then(() => run('play'))"><RotateCw /></button>
        </div>
        <label class="ms">
          <input aria-label="Time in milliseconds" type="number" min="0" :value="input ?? time"
            @input="input = ($event.target as HTMLInputElement).value" @change="setTime(($event.target as HTMLInputElement).value)"
            @keydown.enter="($event.target as HTMLInputElement).blur()" @focus="($event.target as HTMLInputElement).select()">
          ms <Gauge />
        </label>
        <button :aria-pressed="loop" :title="'Loop ' + range" @click="loop = !loop"><Repeat2 /></button>
        <div>
          <button :title="'Mark in · ' + start" :class="{ marked: start }" @click="start = start || time >= (end ?? duration) ? 0 : time">[</button>
          <button :title="'Mark out · ' + (end ?? duration)" :class="{ marked: end }" @click="end = end || time <= start ? undefined : time">]</button>
        </div>
        <button class="magnet" :aria-label="t('Ajustar a las guías')" :aria-pressed="snap" @click="snap = !snap"><Magnet /></button>
      </div>
      <div class="magnification"><input type="range" aria-label="Timeline zoom" min="1" max="5" step=".1" v-model.number="zoom"><button title="Fit timeline" @click="zoom = 1"><ChevronsRightLeft /></button></div>
    </div>
    <MotionSequence v-if="!collapsed" :studio="studio" :snap="snap" :zoom="zoom" @inspect="side = true" @design="emit('design')" />
  </section>
</template>

<style scoped>
/* Keep the desktop metrics on systems without Cantarell. Only this workspace loads it. */
@font-face {
  font-family: "Motion Cantarell";
  src: url("./fonts/Cantarell-VF.otf") format("opentype");
  font-weight: 100 800;
  font-display: swap;
}
.motion-list header, .sequence-tools, .sequence-tools > div, .transport-strip > div {
  display: flex; align-items: center; gap: 2px;
}
.motion-list header, .sequence-tools { flex: none; height: 33px; padding: 0 6px; position: relative }
.motion-list header strong { position: absolute; inset-inline: 0; text-align: center; pointer-events: none; color: var(--muted) }
.motion-list header button:nth-child(3) { margin-right: auto }
.motion-list i { display: block; width: 6px; height: 6px; background: #ffeedd; border-radius: 50% }
.motion-list [aria-pressed=true] i { background: var(--accent) }
.motion-list button, .sequence-tools button {
  background: none; min-height: 0; height: 21px; width: 21px; color: inherit; padding: 0; font: inherit;
}
.motion-list svg, .sequence-tools svg { width: 13px; height: 13px; stroke-width: 2.2 }
.groups { overflow: auto; min-height: 0; scrollbar-width: none }
.groups details { border-top: 1px solid var(--line) }
.groups details[open] { padding-bottom: 6px }
.groups summary { height: 33px; padding: 0 10px 0 12px; color: var(--muted); font-weight: 650; justify-content: space-between }
.groups details[open] summary { color: var(--text) }
.groups details[open] summary svg { transform: rotate(180deg) }
.groups summary svg { width: 12px }
.groups button { height: 23px; width: 100%; gap: 5px; padding: 1px 6px 1px 11px; position: relative; top: -1px; text-align: left }
.groups button:hover:enabled { background: none }
.groups button svg { opacity: .45; stroke-width: 1 }
.groups button span { flex: 1; line-height: 20px; border-radius: 3px; padding: 0 5px 1px; overflow: hidden; text-overflow: ellipsis }
.groups button:hover span { background: var(--raised) }
.groups button[aria-current=true] span { background: #504c48; color: #ffeedd }
.motion-dock { container-type: inline-size; display: flex; flex-direction: column; height: calc(33px + var(--drawer)); overflow: hidden }
.collapsed .motion-dock { height: 33px }
.sequence-tools { justify-content: space-between }
.sequence-tools .transport-strip { gap: 2px; position: absolute; left: 50%; transform: translateX(-50%) }
.transport-strip > div { gap: 1px; overflow: hidden; border-radius: 3px }
.transport-strip button { background: var(--raised); width: 45px; font-size: 12px; font-weight: 650 }
.transport-strip div button { border-radius: 0 }
.transport-strip div:last-of-type button { width: 21px }
.transport-strip button[aria-pressed=true], .transport-strip button.marked { color: #ffae36; background: #503f2c }
.transport-strip button.magnet[aria-pressed=true] { color: #ede838; background: #4e4e31 }
.transport-strip .ms { height: 21px; padding: 0 5px; display: flex; align-items: center; gap: 6px; background: #34402e; color: #83e752; font: 10px monospace; border-radius: 3px }
.transport-strip .ms input[type=number] { width: 42px; background: transparent; border: 0; padding: 0; color: inherit; min-height: 0; font: 11px monospace }
.magnification input[type=range] { width: 60px; background: repeating-linear-gradient(90deg,#403e3b 0 1px,transparent 1px 3px) 0 50% / 100% 7px no-repeat; margin-inline: 10px }
.magnification input::-webkit-slider-thumb { width: 2px; height: 8px; background: var(--muted) }
@container (width < 620px) {
  .magnification input { display: none }
  .sequence-tools .transport-strip { position: static; transform: none }
}
</style>

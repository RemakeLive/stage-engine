<script setup lang="ts">
import { l, formatNumber } from '../i18n.ts'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from 'vue'
import { Camera, Navigation, Focus, Keyboard, Magnet, Maximize, Minimize, Move3D, Rotate3D, Scale3D, Diamond } from '@lucide/vue'
import { runtime, type Viewport } from './runtime.ts'
import { useCanvasWorkspace } from './useWorkspace.ts'
import { editable, toggleKey, transform, type Model, type Transform } from './model.ts'

const props = defineProps<{
  model: Model; id: string; time: number; autoKey: boolean; disabled: boolean
  ratio: number; outside: boolean; hidden: boolean; locked: boolean; playing: boolean; wide: boolean
}>()
const emit = defineEmits<{
  select: [id: string]; edit: [next: Model]; error: [message: string]; seek: [time: number]
  close: []; auto: []; help: []; expand: []; toggle: []
}>()
const tools = [
  ['translate', Move3D, 'W', 'Mover', 'Move'],
  ['rotate', Rotate3D, 'E', 'Girar', 'Rotate'],
  ['scale', Scale3D, 'R', 'Escalar', 'Scale'],
] as const
type Mode = (typeof tools)[number][0]
const { mounted, materialsReady: refreshMaterials } = useCanvasWorkspace()
const caption = ref('')
const viewport = shallowRef<Viewport>()
const canvas = ref<HTMLCanvasElement>()
const mode = ref<Mode>('translate')
const local = ref(false), snap = ref(false), free = ref(false), dragging = ref(false)
const failed = ref(false)
const actor = computed(() => props.model.actors.find(o => o.id === props.id))
const translateOnly = computed(() => !!actor.value || item.value?.kind === 'light')
const effective = computed(() => translateOnly.value ? 'translate' : mode.value)
const axes = computed(() => local.value || effective.value === 'scale' ? 'local' : 'world')
const item = computed(() => props.model.objects.find(o => o.id === props.id))
const canEdit = computed(() => !!(item.value || actor.value) && editable(props.model, props.id, props.time, props.autoKey))
const message = computed(() => {
  if (failed.value) return l('Vista 3D no disponible', '3D view unavailable')
  if (!viewport.value) return l('Preparando la vista 3D…', 'Preparing the 3D view…')
  if (props.hidden) return l('Capa oculta', 'Layer hidden')
  if (props.locked) return l('Capa bloqueada', 'Layer locked')
  if (props.outside) return l('Fuera de la capa', 'Outside layer')
  if (props.playing) return l('Pausa para editar', 'Pause to edit')
  if ((item.value || actor.value) && !canEdit.value) return l('Activa Auto o inserta una clave', 'Enable Auto or insert a key')
  return ''
})
const report = (e: unknown) => emit('error', e instanceof Error ? e.message : String(e))
const flying = ref(false)
const flightName = computed(() => l('Vuelo libre', 'Free flight'))
const flightGuide = computed(() => l('WASD para moverte · Espacio para subir · Mayús para bajar · Arrastra para mirar · Esc para salir',
  'WASD to move · Space to rise · Shift to descend · Drag to look · Esc to exit'))
const flightBlocked = computed(() => !viewport.value || failed.value || dragging.value || props.playing || props.hidden || props.outside)
function stopFlight() {
  if (!flying.value) return
  flying.value = false
  viewport.value?.flight(false)
}
function toggleFlight() {
  if (flying.value) return stopFlight()
  if (flightBlocked.value) return
  focus()
  flying.value = true
  viewport.value?.flight(true)
}
watch(flightBlocked, blocked => { if (blocked) stopFlight() })
const flightKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'])
function release(e: KeyboardEvent) {
  if (flying.value && flightKeys.has(e.code)) viewport.value?.flightKey(e.code, false)
}
function hotkey(e: KeyboardEvent) {
  if (flying.value) {
    if (e.code === 'Escape') stopFlight()
    else if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
    else if (e.key.toUpperCase() === 'C') {
      stopFlight()
      viewport.value?.resetView()
    } else if (flightKeys.has(e.code)) {
      if (!e.repeat) viewport.value?.flightKey(e.code, true)
    } else return
    e.preventDefault()
    e.stopPropagation()
    return
  }
  if (e.repeat && flightKeys.has(e.code)) return
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
  const k = e.key.toUpperCase()
  const tool = tools.find(t => t[2] === k)
  if (tool && !translateOnly.value) mode.value = tool[0]
  else if (k === 'Q' && effective.value !== 'scale') local.value = !local.value
  else if (k === 'S') snap.value = !snap.value
  else if (k === 'F') viewport.value?.frame()
  else if (k === 'C') viewport.value?.resetView()
  else if (k === ' ' && !e.repeat) emit('toggle')
  else if (k === 'ESCAPE' && dragging.value) viewport.value?.cancel()
  else if (k === 'K' && !e.repeat && !props.disabled && props.id !== '@world') {
    try { emit('edit', toggleKey(props.model, props.id, props.time)) } catch (error) { report(error) }
  } else return
  e.stopPropagation()
  e.preventDefault()
}
function focus() { canvas.value?.focus({ preventScroll: true }) }
function problem(message: string) { failed.value = true; report(message) }
let disposed = false
onMounted(async () => {
  window.addEventListener('blur', stopFlight)
  document.addEventListener('visibilitychange', stopFlight)
  try {
    const { createViewport } = await runtime()
    if (disposed || !canvas.value) return
    viewport.value = createViewport(canvas.value, {
      pick(id?: string) { emit('select', id ?? '') },
      orbit(active: boolean) { free.value = active },
      drag(active: boolean) { dragging.value = active },
      error: problem,
      materialsReady() {
        // A rebuild (including Undo) supersedes the previous scene's error.
        failed.value = false
        refreshMaterials()
      },
      caption(text) { caption.value = text },
      commit(id: string, value: Transform) {
        if (props.disabled || props.id !== id) return
        try { emit('edit', transform(props.model, id, props.time, value, props.autoKey)) } catch (e) { report(e) }
      },
    })
    mounted(viewport.value)
    // Never steal focus if the user moved to the inspector during loading.
    if (document.activeElement === document.body) focus()
  } catch (e) { if (!disposed) problem(String(e)) }
})
watchEffect(() => {
  viewport.value?.update(props.model, props.time, item.value?.id ?? actor.value?.id, {
    mode: effective.value, space: axes.value, snap: snap.value,
    enabled: !props.disabled, transformable: canEdit.value,
  })
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('blur', stopFlight)
  document.removeEventListener('visibilitychange', stopFlight)
  stopFlight()
  mounted()
  viewport.value?.dispose()
})
</script>

<template>
  <div class="native-workspace" :data-selection="id" :data-dragging="dragging">
    <div class="native-toolbar bar">
      <div class="workspace-modes">
        <button :aria-pressed="false" :title="l('Composición', 'Composition')" @click="emit('close')">2D</button>
        <button :aria-pressed="true" @click="focus">3D</button>
      </div>
      <div class="native-tools">
        <button v-for="[name, icon, key, esName, enName] in tools" :key="name" class="icon" :data-mode="name"
          :aria-label="l(esName,enName)" :aria-keyshortcuts="key" :title="l(esName,enName) + ' (' + key + ')'"
          :aria-pressed="effective === name" :disabled="translateOnly && name !== 'translate'"
          @click="mode = name; focus()"><component :is="icon" /></button>
      </div>
      <button data-action="space" :aria-pressed="axes === 'local'" :disabled="effective === 'scale'"
        :title="l('Ejes locales / globales (Q) · Escala siempre local', 'Local / world axes (Q) · Scale is always local')"
        @click="local = !local; focus()">{{ axes === 'local' ? l('Local', 'Local', undefined, 'Local (ejes)') : l('Mundo','World') }}</button>
      <button class="icon" :aria-pressed="snap" :aria-label="l('Ajustar', 'Snap')" :title="l('Ajustar', 'Snap') + ' (S) · 0.25 / 15° / 0.1'" @click="snap = !snap; focus()"><Magnet /></button>
      <button class="icon" data-action="flight" :aria-pressed="flying" :disabled="flightBlocked"
        :aria-label="flightName" :aria-description="flightGuide" :title="flightName + ' · ' + flightGuide"
        @mousedown.prevent @click="toggleFlight"><Navigation /></button>
      <button data-action="auto-key" :aria-pressed="autoKey" :aria-label="l('Clave automática', 'Auto-key')" :title="l('Clave automática', 'Auto-key')" @click="emit('auto'); focus()"><Diamond />{{ l('Auto', 'Auto') }}</button>
      <span class="grow" />
      <button class="icon" data-action="frame" :aria-label="l('Encuadrar', 'Frame selection')" :title="l('Encuadrar', 'Frame selection') + ' (F)'" :disabled="!item && !actor" @click="viewport?.frame(); focus()"><Focus /></button>
      <button class="icon" data-action="camera" :aria-pressed="!free" :aria-label="l('Volver a cámara', 'Reset view')" :title="l('Volver a cámara', 'Reset view') + ' (C)'" @click="viewport?.resetView(); focus()"><Camera /></button>
      <button class="icon" :aria-label="l('Atajos 3D','3D shortcuts')" :title="l('Atajos 3D','3D shortcuts')" @click="emit('help')"><Keyboard /></button>
      <button class="icon" :aria-pressed="wide" :aria-label="l('Ampliar el lienzo','Expand canvas')" @click="emit('expand')"><Minimize v-if="wide" /><Maximize v-else /></button>
    </div>
    <div class="native-area" :style="{ '--ratio': ratio }">
      <canvas ref="canvas" class="native-surface" :class="{ flying }" @blur="stopFlight" @keyup="release" tabindex="0" :aria-label="l('Vista 3D','3D viewport')" aria-describedby="native-guide" @keydown="hotkey" />
      <div v-if="caption" class="native-caption">{{ caption }}</div>
      <span class="view-label">{{ flying ? flightName : free ? l('Perspectiva','Perspective') : l('Cámara','Camera') }} · {{ formatNumber(time / 1000, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} s</span>
      <div v-if="message" class="view-message" role="status">
        {{ message }}
        <button v-if="outside" @click="emit('seek', 0)">{{ l('Ir al inicio', 'Go to start') }}</button>
      </div>
    </div>
    <div class="native-guide" id="native-guide">
      <strong v-if="flying" role="status">{{ flightGuide }}</strong>
      <template v-else>
      <span>{{ l('Arrastra para orbitar · Mayús para desplazar · Rueda para acercar', 'Drag to orbit · Shift to pan · Scroll to zoom') }}</span>
      <span>{{ l('Un dedo para orbitar · Dos para acercar o desplazar', 'One finger to orbit · Two to zoom or pan') }}</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.native-workspace { flex: 1; display: flex; flex-direction: column; min-height: 0; background: var(--ground) }
.native-toolbar button { flex: none; padding-inline: 7px; background: none; color: var(--muted) }
.native-toolbar button[aria-pressed=true] { background: var(--raised); color: var(--accent-text) }
.native-toolbar [data-action=auto-key][aria-pressed=true] svg { fill: currentColor }
.native-tools { display: flex; gap: 2px }
.native-area { container-type: size; position: relative; min-height: 0; flex: 1; display: grid; place-items: center; overflow: hidden }
.native-surface { width: min(100cqw, calc(100cqh * var(--ratio))); height: min(100cqh, calc(100cqw / var(--ratio))); display: block; touch-action: none; outline-offset: -2px }
.native-guide { padding: 6px; font-size: 12px; text-align: center; color: var(--muted) }
.native-surface.flying { cursor: grab }
.native-surface.flying:active { cursor: grabbing }
.native-guide strong { color: var(--accent-text); font-weight: 500 }
.native-guide span + span { display: none }
.native-caption { position: absolute; width: min(88cqw, calc(88cqh * var(--ratio))); bottom: calc(50% - min(45cqh, 45cqw / var(--ratio))); text-align: center; color: white; font: 600 clamp(14px, 3cqw, 48px)/1.2 system-ui, sans-serif; text-shadow: 0 2px 5px #101522, 0 0 12px #101522; pointer-events: none }
.view-label, .view-message { position: absolute; left: 10px; top: 10px; background: #16191de6; color: white; padding: 5px 9px; border-radius: 6px; pointer-events: none; font-size: 12px }
.view-message { top: auto; bottom: 10px; pointer-events: auto }
.view-message button { margin-left: 6px }
@container (width < 550px) {
  .native-toolbar { flex-wrap: wrap; justify-content: center; padding: 4px; gap: 2px }
  .native-toolbar .grow { display: none }
  .native-guide span:first-child { display: none }
  .native-guide span + span { display: inline }
}
@media (pointer: coarse) {
  .native-toolbar button { min-width: 36px; min-height: 36px }
  .native-guide span:first-child { display: none }
  .native-guide span + span { display: inline }
}
</style>

<script setup lang="ts">
import { l } from '../i18n.ts'
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { ChevronDown, DiamondMinus, DiamondPlus } from '@lucide/vue'
import { maxKeys, put, replaceActor, type Action, type Actor, type BodyShape, type Model, type Rig } from './model.ts'
import { runtime } from './runtime.ts'

const props = defineProps<{ model: Model; actor: Actor; time: number; disabled: boolean }>()
const emit = defineEmits<{ edit: [next: Model]; error: [message: string] }>()
const rig = computed(() => props.actor.look.kind === 'minecraft' ? 'minecraft' : props.actor.look.rig ?? 'R15')
const tones = computed(() => [
  { name: 'skin', label: l('Piel', 'Skin'), fallback: '#e8b98f' },
  { name: 'shirt', label: l('Camiseta', 'Shirt'), fallback: '#2f6f73' },
  { name: 'pants', label: l('Pantalones', 'Pants'), fallback: '#33415c' },
] as const)
const presets = shallowRef<string[]>([])
let disposed = false
onBeforeUnmount(() => { disposed = true })
onMounted(async () => {
  try {
    const api = await runtime()
    if (!disposed) presets.value = api.presetNames
  } catch (error) { if (!disposed) emit('error', String(error)) }
})
const actions = computed(() => [...new Set([...presets.value, ...Object.keys(props.actor.clips ?? {})])])
const active = computed(() => props.actor.cues.findLast(c => c.at <= props.time) ?? props.actor.cues[0])
const current = computed(() => props.actor.cues.find(c => c.at === props.time))
const full = computed(() => !current.value && props.actor.cues.length >= maxKeys)
const labels: Record<string, string> = {
  idle: 'Reposo', walk: 'Caminar', run: 'Correr', sneak: 'Sigilo', jump: 'Saltar', flip: 'Mortal atrás',
  climb: 'Escalar', swim: 'Nadar', fly: 'Volar', sit: 'Sentarse', wave: 'Saludar', clap: 'Aplaudir',
  point: 'Señalar', cheer: 'Celebrar', dance: 'Bailar', punch: 'Puñetazos', sword: 'Espadazo',
  kick: 'Patada', hurt: 'Recibir golpe', death: 'Caer derrotado',
  amaze: 'Asombro', cower: 'Encogerse',
}
function label(name: string) {
  if (Object.hasOwn(props.actor.clips ?? {}, name)) return name
  const english = name.charAt(0).toUpperCase() + name.slice(1)
  if (!Object.hasOwn(labels, name)) return english
  return name === 'climb' ? l('Escalar', english, undefined, 'Escalar (movimiento)') : l(labels[name]!, english)
}
function patch(changes: Partial<Actor>) {
  if (props.disabled) return
  const next = { ...props.actor, ...changes }
  if (!next.gaze) delete next.gaze
  emit('edit', replaceActor(props.model, next))
}
function changeRig(kind: Rig) {
  const prior = props.actor.look
  // R6 and R15 share the imported colors, clothing and appearance options.
  if (kind === 'minecraft') patch({ look: { kind } })
  else patch({ look: prior.kind === 'roblox' ? { ...prior, rig: kind } : { kind: 'roblox', rig: kind } })
}
function arms(value: string) {
  if (props.actor.look.kind !== 'minecraft') return
  const look = { ...props.actor.look }
  if (value === 'auto') delete look.slim
  else look.slim = value === 'slim'
  patch({ look })
}
function color(name: string, value: string) {
  const look = props.actor.look
  if (look.kind === 'roblox') patch({ look: { ...look, colors: { ...look.colors, [name]: value } } })
}
function motion(changes: Partial<Action>) {
  if (full.value) return
  patch({ cues: put(props.actor.cues, { play: 'idle', ...active.value, ...changes, at: props.time }) })
}
function numeric(event: Event, previous: number | undefined, apply: (value: number) => void) {
  const input = event.target as HTMLInputElement
  if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
    if (input.valueAsNumber !== previous) apply(input.valueAsNumber)
  } else {
    input.value = previous === undefined ? '' : String(previous)
    emit('error', l('Valor fuera de rango.', 'Value out of range.'))
  }
}
</script>

<template>
  <details open>
    <summary><ChevronDown /><h3>{{ l('Actor y movimiento', 'Actor and motion') }}</h3></summary>
    <label>Rig
      <select :aria-label="l('Rig', 'Rig')" :disabled="disabled" :value="rig" @change="changeRig(($event.target as HTMLSelectElement).value as Rig)">
        <option value="minecraft">Minecraft</option><option value="R15">Roblox R15</option><option value="R6">Roblox R6</option>
      </select>
    </label>
    <label>{{ l('Altura (unidades)', 'Height (units)') }}
      <input type="number" min=".1" max="100" step="any" placeholder="Auto" :value="actor.height" :disabled="disabled"
        @change="numeric($event, actor.height, height => patch({ height }))">
    </label>
    <label>{{ l('Mostrar esqueletos', 'Show skeletons') }}
      <input type="checkbox" :checked="!!model.skeleton" :disabled="disabled" @change="emit('edit', { ...model, skeleton: !model.skeleton })">
    </label>
    <label>{{ l('Movimiento', 'Motion', undefined, 'Movimiento (actor)') }}
      <select :aria-label="l('Movimiento', 'Motion', undefined, 'Movimiento (actor)')" :disabled="disabled || full" :value="active?.play ?? 'idle'" @change="motion({ play: ($event.target as HTMLSelectElement).value })">
        <option v-for="name in actions" :key="name" :value="name">{{ label(name) }}</option>
      </select>
    </label>
    <template v-if="current">
      <label>{{ l('Velocidad de acción', 'Cue speed') }}
        <input type="number" min=".01" max="1000" step="any" :disabled="disabled" :value="current.speed ?? 1"
          @change="numeric($event, current.speed ?? 1, speed => motion({ speed }))">
      </label>
      <label>{{ l('Transición (ms)', 'Fade (ms)') }}
        <input type="number" min="0" max="3600000" step="any" :disabled="disabled" :value="current.fade ?? 200"
          @change="numeric($event, current.fade ?? 200, fade => motion({ fade }))">
      </label>
      <button :disabled="disabled" @click="patch({ cues: actor.cues.filter(c => c.at !== time) })">
        <DiamondMinus />{{ l('Quitar acción', 'Remove cue') }}
      </button>
    </template>
    <template v-else>
      <button :disabled="disabled || full" @click="motion({})"><DiamondPlus />{{ l('Añadir acción', 'Add cue') }}</button>
      <small>{{ l('Cambiar el movimiento añade una acción en este instante.', 'Changing the motion adds a cue at the playhead.') }}</small>
    </template>
    <label>{{ l('Seguir un punto', 'Track a point') }}
      <input type="checkbox" :disabled="disabled" :checked="!!actor.gaze"
        @change="patch(($event.target as HTMLInputElement).checked
          ? { gaze: { target: { point: [0, 8, -4] }, strength: 1 } }
          : { gaze: undefined })">
    </label>
    <template v-if="actor.gaze?.target?.point">
      <label v-for="(axis, i) in (['X', 'Y', 'Z'] as const)" :key="'gaze-' + axis">{{ axis }}
        <input type="number" step=".25" min="-500" max="500" :disabled="disabled" :value="actor.gaze.target.point[i]"
          @change="numeric($event, actor.gaze!.target!.point![i], n => {
            const point = [...actor.gaze!.target!.point!] as [number, number, number]
            point[i] = n
            patch({ gaze: { ...actor.gaze, target: { point } } })
          })">
      </label>
      <label>{{ l('Fuerza', 'Strength') }}
        <input type="number" min="0" max="1" step=".05" :disabled="disabled" :value="actor.gaze.strength ?? 1"
          @change="numeric($event, actor.gaze!.strength ?? 1, strength => patch({ gaze: { ...actor.gaze, strength } }))">
      </label>
    </template>
  </details>
  <details>
    <summary><ChevronDown /><h3>{{ l('Apariencia', 'Appearance') }}</h3></summary>
    <template v-if="actor.look.kind === 'minecraft'">
      <label>{{ l('Brazos', 'Arm width') }}
        <select :disabled="disabled" :value="actor.look.slim === undefined ? 'auto' : actor.look.slim ? 'slim' : 'wide'"
          @change="arms(($event.target as HTMLSelectElement).value)">
          <option value="auto">{{ l('Auto', 'Auto') }}</option>
          <option value="wide">{{ l('Clásicos', 'Classic') }}</option>
          <option value="slim">{{ l('Finos', 'Slim') }}</option>
        </select>
      </label>
      <label>{{ l('Articular extremidades', 'Bend limbs') }}
        <input type="checkbox" :disabled="disabled" :checked="actor.look.bend ?? true"
          @change="patch({ look: { ...actor.look, bend: ($event.target as HTMLInputElement).checked } })">
      </label>
    </template>
    <template v-else>
      <label v-if="rig === 'R15'">{{ l('Complexión', 'Body shape') }}
        <select :disabled="disabled" :value="actor.look.shape ?? 'classic'"
          @change="patch({ look: { ...actor.look, shape: ($event.target as HTMLSelectElement).value as BodyShape } })">
          <option value="classic">{{ l('Clásica', 'Classic') }}</option>
          <option value="slender">{{ l('Delgada', 'Slender') }}</option>
          <option value="buff">{{ l('Fuerte', 'Muscular') }}</option>
          <option value="tall">{{ l('Alta', 'Tall') }}</option>
          <option value="child">{{ l('Infantil', 'Child') }}</option>
        </select>
      </label>
      <label v-for="tone in tones" :key="tone.name">{{ tone.label }}
        <input type="color" :disabled="disabled" :value="actor.look.colors?.[tone.name] ?? tone.fallback"
          @change="color(tone.name, ($event.target as HTMLInputElement).value)">
      </label>
    </template>
  </details>
</template>

<style scoped>
label { display: flex; justify-content: space-between; align-items: center; gap: 5px }
label select { max-width: 60% }
label input[type=number] { width: 36% }
label input[type=color] { width: 36%; height: 30px }
button { width: 100% }
button svg { width: 14px; color: var(--accent-text) }
small { color: var(--muted) }
@media (max-width: 900px), (pointer: coarse) { input[type=number], select, button { min-height: 40px } }
</style>

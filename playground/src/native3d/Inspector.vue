<script setup lang="ts">
import { validReveal, type Reveal } from '../../../extensions/stage-characters/src/rig/reveal.ts'
import { MAX_PARTICLES } from '../../../extensions/stage-characters/src/object-budget.ts'
import { l, formatNumber } from '../i18n.ts'
import { computed, defineAsyncComponent, inject, ref, shallowRef, watch } from 'vue'
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Copy, DiamondMinus, DiamondPlus, RotateCcw, Trash2 } from '@lucide/vue'
import { actorPose, camera, descendants, duplicate, editable, editOutdoors, marks, maxActors, maxLights, maxObjects,
  pose, removeObject, replace, setShot, title, toggleKey, transform,
  type Item, type Key, type Model, type Particle, type Shot, type Transform, type Vec3 } from './model.ts'
import type { ModelClip } from '../../../extensions/stage-characters/src/rig/animation-data.ts'
import type { OutdoorSlot } from '../../../extensions/stage-characters/src/rig/outdoor-data.ts'
import { runtime, type Materials } from './runtime.ts'
import ActorOptions from './ActorOptions.vue'
const OutdoorInspector = defineAsyncComponent(() => import('../../../extensions/stage-characters/src/OutdoorInspector.vue'))
const ModelAnimationInspector = defineAsyncComponent(() => import('../../../extensions/stage-characters/src/ModelAnimationInspector.vue'))
const MaterialInspector = defineAsyncComponent(() => import('../../../extensions/stage-characters/src/MaterialInspector.vue'))

const props = defineProps<{ model: Model; id: string; time: number; autoKey: boolean; disabled: boolean }>()
const emit = defineEmits<{ select: [id: string]; edit: [model: Model, select?: string]; seek: [time: number]; error: [message: string] }>()
const item = computed(() => props.model.objects.find(o => o.id === props.id))
const actor = computed(() => props.model.actors.find(a => a.id === props.id))
const modelMaterials = inject<(id: string) => Materials | undefined>('nativeModelMaterials')
const modelClips = inject<(id: string) => ModelClip[] | undefined>('nativeModelClips')
const clips = computed(() => item.value?.kind === 'model' ? modelClips?.(item.value.id) : undefined)
const surface = computed(() => item.value?.kind === 'model' ? modelMaterials?.(item.value.id) : undefined)
const waterBinding = computed(() => {
  const water = props.model.atmosphere?.outdoors?.water
  if (props.model.environment !== 'cinematic' && item.value?.kind === 'model' && water?.object === item.value.id) return water
})
const waterMaterial = computed(() => {
  const material = waterBinding.value?.material
  if (!material) return ''
  const name = surface.value?.slots.find(slot => slot.id === material)?.name
  return '#' + material.slice('material:'.length) + (name ? ' · ' + name : '')
})
const revealWater = ref(false)
const readSlots = shallowRef<(encoded: string) => OutdoorSlot[]>()
watch(() => props.id, async id => {
  if (id !== '@world') {
    revealWater.value = false
    return
  }
  if (readSlots.value) return
  try { readSlots.value = (await runtime()).outdoorSlots }
  catch (error) { emit('error', String(error)) }
}, { immediate: true })
const children = computed(() => descendants(props.model, props.id))
const groups = computed(() => props.model.objects.filter(o => o.kind === 'group' && !children.value.has(o.id)))
const value = computed(() => actor.value ? actorPose(actor.value, props.time) : item.value && pose(item.value, props.time))
const shot = computed(() => camera(props.model, props.time))
const track = computed(() => marks(props.model, props.id))
const key = computed(() => item.value?.keys?.find(k => k.at === props.time))
const atKey = computed(() => (actor.value ? actor.value.path ?? [] : track.value).some(k => k.at === props.time))
const previous = computed(() => track.value.findLast(k => k.at < props.time))
const next = computed(() => track.value.find(k => k.at > props.time))
const canEdit = computed(() => editable(props.model, props.id, props.time, props.autoKey))
const canToggle = computed(() => atKey.value ? !!item.value || !!actor.value || track.value.length > 1 : editable(props.model, props.id, props.time, true))
const removeTitle = computed(() => children.value.size === 1 ? l('Eliminar objeto', 'Delete object') : l('Mueve los objetos fuera del grupo para eliminarlo', 'Move children out before deleting the group'))
const duplicateTitle = computed(() => actor.value ? l('Duplicar actor', 'Duplicate actor') : l('Duplicar objeto', 'Duplicate object'))
const canDuplicate = computed(() => {
  if (actor.value) return props.model.actors.length < maxActors
  const lights = props.model.objects.filter(o => o.kind === 'light')
  return props.model.objects.length + children.value.size <= maxObjects
    && lights.length + lights.filter(o => children.value.has(o.id)).length <= maxLights
})
const axes = ['X', 'Y', 'Z'] as const
type VectorField = keyof Transform | 'from' | 'to'
const vectors = computed<{ field: VectorField; label: string; data: Vec3 }[]>(() => {
  if (!value.value) return [
    { field: 'from', label: l('Posición de cámara', 'Camera position'), data: shot.value.from },
    { field: 'to', label: l('Objetivo', 'Target'), data: shot.value.to },
  ]
  const position = { field: 'position' as const, label: l('Posición', 'Position'), data: value.value.position }
  return actor.value || item.value?.kind === 'light' ? [position] : [
    position,
    { field: 'rotation', label: l('Rotación (°)', 'Rotation (°)'), data: value.value.rotation },
    { field: 'scale', label: l('Escala', 'Scale'), data: value.value.scale },
  ]
})
const lighting = computed(() => [
  { name: 'exposure', label: l('Exposición', 'Exposure'), min: .3 },
  { name: 'fill', label: l('Luz de relleno', 'Fill light'), min: 0 },
  { name: 'fog', label: l('Densidad de niebla', 'Fog density'), min: .25 },
] as const)
const material = computed(() => [
  { name: 'roughness', label: l('Rugosidad', 'Roughness'), fallback: .6, max: 1 },
  { name: 'metalness', label: l('Metalizado', 'Metalness'), fallback: 0, max: 1 },
  { name: 'opacity', label: l('Opacidad', 'Opacity'), fallback: 1, max: 1 },
  { name: 'emissiveIntensity', label: l('Emisión', 'Emission'), fallback: 0, max: 10 },
] as const)
const particles = computed(() => [
  { name: 'count', label: l('Cantidad', 'Count'), min: 0, max: MAX_PARTICLES },
  { name: 'speed', label: l('Velocidad', 'Speed'), min: -10, max: 10 },
  { name: 'spread', label: l('Dispersión', 'Spread'), min: .1, max: 100 },
  { name: 'size', label: l('Tamaño', 'Size'), min: .1, max: 32 },
] as const)
const particle = computed<Particle>(() => item.value?.particle ?? { count: 256, speed: .5, spread: 3, size: 4 })

function patch(changes: Partial<Item>) {
  const updated = { ...item.value!, ...changes }
  if (!updated.reveal) delete updated.reveal
  if (!updated.parent) delete updated.parent
  if (!updated.name) delete updated.name
  if (!updated.animation) delete updated.animation
  if (!updated.materialOverrides) delete updated.materialOverrides
  if (!updated.life) delete updated.life
  if (!updated.physics) delete updated.physics
  emit('edit', replace(props.model, updated))
}
const reveal = computed(() => item.value?.reveal)
const timing = computed(() => [
  { key: 'enter', label: l('Entrada (ms)', 'Enter (ms)') },
  { key: 'exit', label: l('Salida (ms)', 'Exit (ms)') },
  { key: 'duration', label: l('Duración (ms)', 'Duration (ms)') },
  { key: 'distance', label: l('Desplazamiento', 'Travel distance') },
  { key: 'repeatMs', label: l('Ciclo (ms) · 0 desactiva', 'Cycle (ms) · 0 disables') },
] as const)
function timingChange(event: Event, key: typeof timing.value[number]['key']) {
  const original = reveal.value!
  numeric(event, original[key] ?? 0, value => {
    const next = { ...original, [key]: value }
    if (next.repeatMs === 0) delete next.repeatMs
    if (validReveal(next)) patch({ reveal: next })
    else {
      const input = event.target as HTMLInputElement
      input.value = String(original[key] ?? 0)
      emit('error', l('El ciclo debe incluir ambos movimientos.', 'The cycle must fit both movements.'))
    }
  })
}
function interpolation(value: Key['interpolation']) {
  patch({ keys: item.value!.keys!.map(row => row === key.value ? { ...row, interpolation: value } : row) })
}
const updatePose = (next: Transform) => emit('edit', transform(props.model, props.id, props.time, next, props.autoKey))
const updateShot = (changes: Partial<Shot>) => emit('edit', setShot(props.model, { ...shot.value, ...changes }, props.autoKey))
const pretty = (n: number) => Number(n.toFixed(4))

// Commit once on change. Restore the last sampled value if the edit is invalid.
function numeric(event: Event, original: number, edit: (value: number) => void) {
  const input = event.target as HTMLInputElement
  const n = input.valueAsNumber
  if (Number.isFinite(n) && n >= Number(input.min) && n <= Number(input.max)) {
    if (n !== pretty(original)) edit(n)
    return
  }
  input.value = String(pretty(original))
  emit('error', l('El valor debe estar entre {min} y {max}.', 'Enter a value between {min} and {max}.', { min: Number(input.min), max: Number(input.max) }))
}
function axis(event: Event, field: VectorField, data: Vec3, i: number) {
  numeric(event, data[i]!, n => {
    const updated: Vec3 = [...data]
    updated[i] = n
    if (field === 'from' || field === 'to') {
      const other = field === 'from' ? shot.value.to : shot.value.from
      if (updated.every((v, j) => Math.abs(v - other[j]!) <= 1e-6)) {
        ;(event.target as HTMLInputElement).value = String(pretty(data[i]!))
        emit('error', l('La cámara y su objetivo deben estar separados.', 'Keep the camera and its target apart.'))
        return
      }
      updateShot({ [field]: updated })
    } else updatePose({ ...value.value!, [field]: updated })
  })
}
function remove() {
  if (actor.value) {
    emit('edit', { ...props.model, actors: props.model.actors.filter(a => a !== actor.value) }, '')
    return
  }
  if (children.value.size !== 1 || !item.value) return
  emit('edit', removeObject(props.model, item.value.id), item.value.parent ?? '')
}
function copy() {
  if (canDuplicate.value && !props.disabled) emit('edit', ...duplicate(props.model, props.id))
}
function openWaterSettings() {
  revealWater.value = true
  emit('select', '@world')
}
function onEnter(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement && ['number', 'text'].includes(event.target.type)) event.target.blur()
}
</script>

<template>
  <section class="panel native-inspector" :aria-label="l('Inspector 3D', '3D inspector')" @keydown.enter="onEnter">
    <header v-if="item || actor">
      <input v-if="item" class="title" type="text" maxlength="100" :aria-label="l('Nombre del objeto', 'Object name')" :value="title(item)" :disabled="disabled"
        @change="patch({ name: ($event.target as HTMLInputElement).value.trim() })">
      <h2 v-else>{{ actor?.id }}</h2>
      <button class="icon" :title="duplicateTitle" :aria-label="duplicateTitle" :disabled="disabled || !canDuplicate" @click="copy"><Copy /></button>
      <button class="icon" :title="actor ? l('Eliminar actor', 'Delete actor') : removeTitle"
        :aria-label="actor ? l('Eliminar actor', 'Delete actor') : removeTitle" :disabled="disabled || children.size > 1" @click="remove"><Trash2 /></button>
    </header>
    <header v-else><h2>{{ id === '' ? l('Cámara', 'Camera') : l('Iluminación', 'Lighting') }}</h2></header>

    <div v-if="waterBinding" class="water-binding">
      <p>{{ l('Superficie de agua del exterior animado', 'Animated outdoors water surface') }} · {{ waterMaterial }}</p>
      <button type="button" @click="openWaterSettings">{{ l('Abrir ajustes del agua', 'Open water settings') }} <ArrowRight /></button>
    </div>

    <template v-if="item || actor || id === ''">
      <div class="native-keys">
        <button class="icon" :disabled="!previous || disabled" :aria-label="l('Clave anterior', 'Previous key')" @click="emit('seek', previous!.at)"><ChevronLeft /></button>
        <button :disabled="disabled || !canToggle" @click="emit('edit', toggleKey(model, id, time))">
          <DiamondMinus v-if="atKey" /><DiamondPlus v-else />
          {{ atKey ? l('Quitar clave', 'Remove key') : l('Añadir clave', 'Add key') }}
        </button>
        <button class="icon" :disabled="!next || disabled" :aria-label="l('Clave siguiente', 'Next key')" @click="emit('seek', next!.at)"><ChevronRight /></button>
        <output>{{ formatNumber(time / 1000, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} s</output>
      </div>
      <label v-if="key" class="prop-row">{{ l('Interpolación', 'Interpolation') }}
        <select :aria-label="l('Interpolación', 'Interpolation')" :disabled="disabled" :value="key.interpolation ?? 'linear'" @change="interpolation(($event.target as HTMLSelectElement).value as Key['interpolation'])">
          <option value="linear">{{ l('Lineal', 'Linear') }}</option><option value="smooth">{{ l('Suave', 'Smooth') }}</option><option value="hold">{{ l('Mantener', 'Hold') }}</option>
        </select>
      </label>
      <p v-if="!canEdit" class="hint">{{ canToggle ? l('Añade una clave o activa Auto para editar aquí.', 'Add a key or enable Auto to edit here.') : l('Se alcanzó el límite de claves.', 'Key limit reached.') }}</p>

      <details open>
        <summary><ChevronDown /><h3>{{ actor ? l('Transformación', 'Transform') : item ? l('Transformación local', 'Local transform') : l('Encuadre', 'Framing') }}</h3></summary>
        <label v-if="item && groups.length" class="prop-row">{{ l('Grupo', 'Parent') }}
          <select :aria-label="l('Grupo', 'Parent')" :title="l('Conserva las coordenadas locales al cambiar de grupo', 'Changing parent preserves local coordinates')"
            :value="item.parent ?? ''" :disabled="disabled || 'physics' in item" @change="patch({ parent: ($event.target as HTMLSelectElement).value })">
            <option value="">{{ l('Escena', 'Scene') }}</option>
            <option v-for="group in groups" :key="group.id" :value="group.id">{{ title(group) }}</option>
          </select>
        </label>
        <fieldset v-for="row in vectors" :key="row.field" :disabled="disabled || !canEdit">
          <legend>{{ row.label }}</legend>
          <div class="coordinates">
            <label v-for="(name, i) in axes" :key="name">
              <span>{{ name }}</span>
              <input type="number" :aria-label="row.label + ' ' + name" :value="pretty(row.data[i]!)"
                :min="row.field === 'scale' ? .0001 : -1e6" :max="row.field === 'scale' ? 1000 : 1e6" step="any"
                @change="axis($event, row.field, row.data, i)">
            </label>
          </div>
        </fieldset>
        <label v-if="actor && value" class="prop-row">{{ l('Giro Y (°)', 'Yaw (°)') }}
          <input type="number" min="-1e6" max="1e6" step="any" :disabled="disabled || !canEdit" :value="pretty(value.rotation[1])"
            @change="axis($event, 'rotation', value.rotation, 1)">
        </label>
        <button v-if="item || actor" class="reset" :disabled="disabled || !canEdit" @click="updatePose({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })">
          <RotateCcw />{{ l('Restablecer transformación', 'Reset transform') }}
        </button>
        <template v-else>
          <label class="prop-row">{{ l('Campo de visión (°)', 'Field of view (°)') }}
            <input type="number" min="10" max="100" step="1" :value="pretty(shot.fov)" :disabled="disabled || !canEdit"
              @change="numeric($event, shot.fov, fov => updateShot({ fov }))">
          </label>
          <label class="prop-row"><span>{{ l('Corte de cámara', 'Camera cut') }}</span>
            <input type="checkbox" :disabled="disabled || !atKey" :checked="!!shot.cut" @change="updateShot({ cut: !shot.cut })">
          </label>
        </template>
      </details>
    </template>

    <details v-if="item?.kind === 'group'" open>
      <summary><ChevronDown /><h3>{{ l('Transición de grupo', 'Group transition') }}</h3></summary>
      <label class="prop-row">{{ l('Activar transición', 'Enable transition') }}
        <input type="checkbox" :disabled="disabled" :checked="!!reveal"
          @change="patch({ reveal: reveal ? undefined : { enter: 0, exit: 3000, duration: 800, direction: 'up', easing: 'smooth', distance: 1 } })">
      </label>
      <template v-if="reveal">
        <label v-for="field in timing" :key="field.key" class="prop-row">{{ field.label }}
          <input type="number" :disabled="disabled" :min="field.key === 'duration' ? 1 : 0"
            :max="field.key === 'distance' ? 10000 : 3600000" step="any" :value="reveal[field.key] ?? 0"
            @change="timingChange($event, field.key)">
        </label>
        <label class="prop-row">{{ l('Dirección de entrada', 'Entry direction') }}
          <select :disabled="disabled" :value="reveal.direction"
            @change="patch({ reveal: { ...reveal, direction: ($event.target as HTMLSelectElement).value as Reveal['direction'] } })">
            <option value="up">↑ +Y</option><option value="down">↓ −Y</option>
            <option value="right">→ +X</option><option value="left">← −X</option>
          </select>
        </label>
        <label class="prop-row">{{ l('Interpolación', 'Interpolation') }}
          <select :disabled="disabled" :value="reveal.easing"
            @change="patch({ reveal: { ...reveal, easing: ($event.target as HTMLSelectElement).value as Reveal['easing'] } })">
            <option value="linear">{{ l('Lineal', 'Linear') }}</option><option value="smooth">{{ l('Suave', 'Smooth') }}</option>
          </select>
        </label>
        <p class="hint">{{ l('La salida antes de la entrada cruza el final del ciclo.', 'Exit before entry wraps across the loop.') }}</p>
      </template>
    </details>
    <ActorOptions v-if="actor" :model="model" :actor="actor" :time="time" :disabled="disabled"
      @edit="emit('edit', $event)" @error="emit('error', $event)" />
    <fieldset v-else-if="item?.kind === 'model'" :disabled="disabled">
      <ModelAnimationInspector v-if="clips?.length" :key="'clip-' + item.id" :clips="clips"
        :animation="item.animation" :time="time" @change="patch({ animation: $event })" />
      <MaterialInspector v-if="surface" :key="item.id" :slots="surface.slots" :preview="surface.preview"
        :overrides="item.materialOverrides" @change="patch({ materialOverrides: $event })" />
      <p v-else class="hint">{{ l('Cargando materiales…', 'Loading materials…') }}</p>
    </fieldset>
    <details v-if="item?.kind === 'model' && !('voxel' in item)" open>
      <summary><ChevronDown /><h3>{{ l('Vida procedural', 'Procedural life') }}</h3></summary>
      <label class="prop-row">{{ l('Modo', 'Mode') }}
        <select :aria-label="l('Modo', 'Mode')" :disabled="disabled" :value="item.life?.mode ?? ''"
          @change="patch({ life: ($event.target as HTMLSelectElement).value
            ? { mode: ($event.target as HTMLSelectElement).value as NonNullable<Item['life']>['mode'], enabled: true, rate: item.life?.rate ?? 1, amplitude: item.life?.amplitude ?? 1, phaseMs: item.life?.phaseMs ?? 0 }
            : undefined })">
          <option value="">{{ l('Ninguno', 'None') }}</option>
          <option value="flap">flap</option><option value="walk">walk</option>
          <option value="hop">hop</option><option value="swim">swim</option>
        </select>
      </label>
      <label v-if="item.life" class="prop-row">{{ l('Velocidad', 'Rate') }}
        <input type="number" min="-8" max="8" step=".05" :disabled="disabled" :value="item.life.rate ?? 1"
          @change="numeric($event, item.life.rate ?? 1, rate => patch({ life: { ...item!.life!, rate } }))">
      </label>
      <label v-if="item.life" class="prop-row">{{ l('Amplitud', 'Amplitude') }}
        <input type="number" min="0" max="2" step=".05" :disabled="disabled" :value="item.life.amplitude ?? 1"
          @change="numeric($event, item.life.amplitude ?? 1, amplitude => patch({ life: { ...item!.life!, amplitude } }))">
      </label>
    </details>
    <details v-if="item && item.kind !== 'group' && item.kind !== 'light' && item.kind !== 'particles'" open>
      <summary><ChevronDown /><h3>{{ l('Física', 'Physics') }}</h3></summary>
      <label class="prop-row">{{ l('Cuerpo', 'Body') }}
        <select :aria-label="l('Cuerpo', 'Body')" :disabled="disabled || !!item.parent" :value="item.physics?.body ?? ''"
          @change="patch({ physics: ($event.target as HTMLSelectElement).value
            ? { body: ($event.target as HTMLSelectElement).value as 'static' | 'dynamic', mass: item.physics?.mass ?? 1 }
            : undefined })">
          <option value="">{{ l('Ninguno', 'None') }}</option>
          <option value="static">{{ l('Estático', 'Static') }}</option>
          <option value="dynamic">{{ l('Dinámico', 'Dynamic') }}</option>
        </select>
      </label>
      <label v-if="item.physics?.body === 'dynamic'" class="prop-row">{{ l('Masa', 'Mass') }}
        <input type="number" min=".01" max="1000" step=".05" :disabled="disabled" :value="item.physics.mass ?? 1"
          @change="numeric($event, item.physics.mass ?? 1, mass => patch({ physics: { ...item!.physics!, mass } }))">
      </label>
      <p v-if="item.parent" class="hint">{{ l('Quita el grupo padre antes de activar la física.', 'Remove the parent group before enabling physics.') }}</p>
    </details>
    <details v-if="item && item.kind !== 'group' && item.kind !== 'model'" open>
      <summary><ChevronDown /><h3>{{ item.kind === 'light' ? l('Luz puntual', 'Point light') : l('Material', 'Material') }}</h3></summary>
      <label class="prop-row">{{ l('Color', 'Color') }}<input type="color" :disabled="disabled" :value="item.color ?? (item.kind === 'light' ? '#ffffff' : '#d6c7ad')" @change="patch({ color: ($event.target as HTMLInputElement).value })"></label>
      <label v-if="item.kind === 'light'" class="prop-row">{{ l('Intensidad', 'Intensity') }}
        <input type="number" min="0" max="100" step="1" :value="item.intensity ?? 15" :disabled="disabled"
          @change="numeric($event, item.intensity ?? 15, intensity => patch({ intensity }))">
      </label>
      <template v-else-if="item.kind === 'particles'">
        <label v-for="m in particles" :key="m.name" class="prop-row">{{ m.label }}
          <input type="number" :min="m.min" :max="m.max" :step="m.name === 'count' ? 1 : .1" :value="particle[m.name]" :disabled="disabled"
            @change="numeric($event, particle[m.name], n => patch({ particle: { ...particle, [m.name]: m.name === 'count' ? Math.round(n) : n } }))">
        </label>
      </template>
      <template v-else>
        <label v-for="m in material" :key="m.name" class="prop-row">{{ m.label }}
          <input type="number" min="0" :max="m.max" step=".05" :value="item.material?.[m.name] ?? m.fallback" :disabled="disabled"
            @change="numeric($event, item.material?.[m.name] ?? m.fallback, n => patch({ material: { ...item!.material, [m.name]: n } }))">
        </label>
        <label class="prop-row">{{ l('Color de emisión', 'Emission color') }}
          <input type="color" :value="item.material?.emissive ?? '#000000'" :disabled="disabled"
            @change="patch({ material: { ...item.material, emissive: ($event.target as HTMLInputElement).value } })">
        </label>
      </template>
    </details>
    <template v-if="id === '@world'">
      <label class="prop-row">{{ l('Fondo', 'Background') }}
        <input type="color" :value="model.background" :disabled="disabled" @change="emit('edit', { ...model, background: ($event.target as HTMLInputElement).value })">
      </label>
      <label v-for="m in lighting" :key="m.name" class="prop-row">{{ m.label }}
        <input type="number" :min="m.min" max="2" step=".05" :value="model.lighting[m.name] ?? 1" :disabled="disabled"
          @change="numeric($event, model.lighting[m.name] ?? 1, n => emit('edit', { ...model, lighting: { ...model.lighting, [m.name]: n } }))">
      </label>
      <label class="prop-row"><span>{{ l('Activar tormenta', 'Enable storm') }}</span>
        <input type="checkbox" :aria-label="l('Activar tormenta', 'Enable storm')" :disabled="disabled" :checked="!!model.storm"
          @change="emit('edit', ($event.target as HTMLInputElement).checked
            ? { ...model, storm: { intensity: 1, position: [0, 0, 0], radius: 18, seed: 1 } }
            : (({ storm, ...rest }) => rest)(model))">
      </label>
      <template v-if="model.storm">
        <label class="prop-row">{{ l('Intensidad', 'Intensity') }}
          <input type="number" min="0" max="2" step=".05" :disabled="disabled" :value="model.storm.intensity ?? 1"
            @change="numeric($event, model.storm.intensity ?? 1, intensity => emit('edit', { ...model, storm: { ...model.storm, intensity } }))">
        </label>
        <label class="prop-row">{{ l('Radio', 'Radius') }}
          <input type="number" min="1" max="500" step="1" :disabled="disabled" :value="model.storm.radius ?? 18"
            @change="numeric($event, model.storm.radius ?? 18, radius => emit('edit', { ...model, storm: { ...model.storm, radius } }))">
        </label>
        <label class="prop-row">{{ l('Semilla', 'Seed') }}
          <input type="number" min="0" max="1000000000" step="1" :disabled="disabled" :value="model.storm.seed ?? 1"
            @change="numeric($event, model.storm.seed ?? 1, seed => emit('edit', { ...model, storm: { ...model.storm, seed: Math.round(seed) } }))">
        </label>
        <fieldset>
          <legend>{{ l('Posición de la tormenta', 'Storm position') }}</legend>
          <div class="coordinates">
            <label v-for="(name, i) in axes" :key="'storm-' + name">
              <span>{{ name }}</span>
              <input type="number" min="-500" max="500" step=".25" :disabled="disabled" :value="pretty((model.storm.position ?? [0, 0, 0])[i]!)"
                @change="numeric($event, (model.storm.position ?? [0, 0, 0])[i]!, n => {
                  const position = [...(model.storm?.position ?? [0, 0, 0])] as Vec3
                  position[i] = n
                  emit('edit', { ...model, storm: { ...model.storm, position } })
                })">
            </label>
          </div>
        </fieldset>
      </template>
      <fieldset v-if="readSlots && model.environment !== 'cinematic'" :disabled="disabled">
        <OutdoorInspector :objects="model.objects" :settings="model.atmosphere?.outdoors"
          :read-slots="readSlots" :reveal-water="revealWater" @change="emit('edit', editOutdoors(model, $event))" />
      </fieldset>
    </template>
  </section>
</template>

<style scoped>
.native-inspector > * { flex: none }
.native-inspector header { padding-bottom: 6px }
.native-inspector header :is(.title, h2) { flex: 1; min-width: 0; text-overflow: ellipsis; overflow: hidden }
.water-binding { display: grid; justify-items: start; gap: 6px; padding: 8px; border: 1px solid var(--line); border-radius: 6px }
.water-binding p { margin: 0; overflow-wrap: anywhere }
.water-binding svg { width: 14px; color: var(--accent-text) }
.native-keys, .prop-row { display: flex; align-items: center; justify-content: space-between; gap: 4px }
.native-keys button:not(.icon) { flex: 1; padding-inline: 6px }
.native-keys output { font: 11px 'JetBrains Mono Variable', monospace }
.native-keys svg, .reset svg { width: 14px; color: var(--accent-text) }
.prop-row select { max-width: 65% }
.prop-row input[type=number] { width: 36% }
.prop-row input[type=color] { width: 36%; height: 30px }
fieldset { min-inline-size: 0; margin: 0; padding: 0; border: 0 }
legend { padding: 0 0 4px; color: var(--muted); font-size: 12px }
.coordinates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px }
.coordinates label { display: flex; align-items: center; position: relative; min-width: 0 }
.coordinates span { position: absolute; left: 7px; color: var(--muted); font: 11px 'JetBrains Mono Variable', monospace; pointer-events: none }
.native-inspector .coordinates input[type=number] { padding-inline: 20px 3px; width: 100% }
.reset { width: 100% }
@media (max-width: 900px), (pointer: coarse) { .native-inspector :is(input[type=number], select, button) { min-height: 40px } }
</style>

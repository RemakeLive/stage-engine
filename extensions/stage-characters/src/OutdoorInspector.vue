<script setup lang="ts">
import { computed, reactive, shallowRef, watch, watchPostEffect } from 'vue'
import { outdoorDefaults, type OutdoorSlot, type Outdoors } from './rig/outdoor-data.ts'

type Target = 'water' | 'dome'
const props = defineProps<{
  es: boolean
  settings?: Outdoors
  objects: { id: string; name?: string; kind: string; glb?: string; voxel?: unknown }[]
  readSlots: (encoded: string) => OutdoorSlot[]
  revealWater?: boolean
}>()
const emit = defineEmits<{ change: [update?: (settings: Outdoors) => void] }>()
const l = (es: string, en: string) => (props.es ? es : en)
const waterControls = shallowRef<HTMLElement>()
function setWaterControls(element: unknown) {
  waterControls.value = element instanceof HTMLElement ? element : undefined
}
watchPostEffect(() => {
  if (!props.revealWater || !waterControls.value) return
  // Focus the group so navigation also works when playback disables its fields.
  waterControls.value.scrollIntoView({ block: 'start', inline: 'nearest' })
  waterControls.value.focus({ preventScroll: true })
})

const skyFields = [
  ['cycleMs', 'Ciclo (ms)', 'Cycle (ms)', 1000, 3600000],
  ['azimuth', 'Acimut solar (°)', 'Sun azimuth (°)', 0, 360],
  ['elevation', 'Altura solar (°)', 'Sun elevation (°)', 1, 90],
  ['travel', 'Recorrido solar (°)', 'Sun travel (°)', 0, 180],
  ['clouds', 'Nubosidad', 'Cloud cover', 0, 1],
  ['wind', 'Viento', 'Wind', 0, 1],
  ['rain', 'Lluvia', 'Rain', 0, 1],
] as const
const waterFields = [
  ['level', 'Nivel del agua (Y local)', 'Water level (local Y)', -500, 500],
  ['ripples', 'Ondulación', 'Ripples', 0, 1],
  ['reflectivity', 'Reflectividad', 'Reflectivity', 0, 1],
] as const
const targets = [
  ['water', 'Modelo de agua', 'Water model', 'Material de agua', 'Water material'],
  ['dome', 'Modelo de la cúpula', 'Sky dome model', 'Material de la cúpula', 'Sky dome material'],
] as const

function changeNumber(event: Event, key: (typeof skyFields)[number][0] | (typeof waterFields)[number][0]) {
  if (!props.settings) return
  const input = event.target as HTMLInputElement
  const value = input.valueAsNumber
  if (key === 'level' || key === 'ripples' || key === 'reflectivity') {
    const water = props.settings.water
    if (!water) return
    if (!input.validity.valid || !Number.isFinite(value)) input.value = String(water[key])
    else if (value !== water[key])
      emit('change', (settings) => {
        settings.water![key] = value
      })
  } else {
    if (!input.validity.valid || !Number.isFinite(value)) input.value = String(props.settings[key])
    else if (value !== props.settings[key])
      emit('change', (settings) => {
        settings[key] = value
      })
  }
}
function reflect(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'sky' || value === 'planar')
    emit('change', (settings) => {
      settings.water!.reflection = value
    })
}

// The current binding stays live until a material is explicitly selected.
// Decode only selected GLBs, never on each timeline tick or numeric edit.
const models = computed(() => props.objects.filter((o) => o.kind === 'model' && o.glb && !o.voxel))
const pending = reactive<Partial<Record<Target, string>>>({})
function clearSelection() {
  delete pending.water
  delete pending.dome
}
watch(() => props.settings, clearSelection)
function reset() {
  clearSelection()
  emit('change', (settings) => {
    delete settings.water
    delete settings.dome
    Object.assign(settings, outdoorDefaults())
  })
}
function model(target: Target) {
  return pending[target] ?? props.settings?.[target]?.object ?? ''
}
function chooseModel(target: Target, event: Event) {
  const id = (event.target as HTMLSelectElement).value
  if (id && id !== props.settings?.[target]?.object) pending[target] = id
  else {
    delete pending[target]
    if (!id && props.settings?.[target])
      emit('change', (settings) => {
        delete settings[target]
      })
  }
}
const slots = computed(() => {
  const cache = new Map<string, OutdoorSlot[]>()
  function read(target: Target) {
    const glb = models.value.find((m) => m.id === model(target))?.glb
    if (!glb) return []
    if (!cache.has(glb)) cache.set(glb, props.readSlots(glb))
    return cache.get(glb)!
  }
  return { water: read('water').filter((s) => !s.unlit), dome: read('dome') }
})
function available(target: Target) {
  const other = props.settings?.[target === 'water' ? 'dome' : 'water']
  return slots.value[target].filter((slot) => model(target) !== other?.object || slot.id !== other.material)
}
function bind(target: Target, event: Event) {
  const object = model(target)
  const selected = (event.target as HTMLSelectElement).value
  const material = available(target).find((s) => s.id === selected)?.id
  if (!object || !material) return
  delete pending[target]
  emit('change', (settings) => {
    if (target === 'water') {
      const defaults = { level: 0, ripples: 0.5, reflectivity: 0.5, reflection: 'sky' as const }
      settings.water = { ...(settings.water ?? defaults), object, material }
    } else settings.dome = { object, material }
  })
}
</script>

<template>
  <section class="outdoors">
    <label class="toggle"
      ><input type="checkbox" :checked="!!settings" @change="settings ? emit('change') : reset()" />{{
        l('Exterior animado', 'Animated outdoors')
      }}</label
    >
    <template v-if="settings">
      <small>{{
        l(
          'En toda la escena. Nubosidad, viento y lluvia de 0 a 1.',
          'Scene-wide. Set cloud cover, wind and rain from 0 to 1.',
        )
      }}</small>
      <label v-for="[key, es, en, min, max] in skyFields" :key="key" class="scalar">
        {{ l(es, en) }}
        <input
          type="number"
          :min="min"
          :max="max"
          :step="key === 'cycleMs' ? 1 : 'any'"
          :value="settings[key]"
          @change="changeNumber($event, key)"
        />
      </label>
      <small v-if="!models.length">{{
        l(
          'Importa un GLB para elegir una superficie de agua o una cúpula.',
          'Import a GLB to select a water surface or sky dome.',
        )
      }}</small>
      <div v-else v-for="[target, es, en, slotEs, slotEn] in targets" :key="target" class="target"
        :ref="target === 'water' ? setWaterControls : undefined"
        :tabindex="target === 'water' && revealWater ? -1 : undefined"
        :role="target === 'water' ? 'group' : undefined"
        :aria-label="target === 'water' ? l('Ajustes del agua', 'Water settings') : undefined">
        <label>
          {{ l(es, en) }}
          <select :aria-label="l(es, en)" :value="model(target)" @change="chooseModel(target, $event)">
            <option value="">{{ l('Ninguno', 'None') }}</option>
            <option v-for="item in models" :key="item.id" :value="item.id">
              {{ item.name ? item.name + ' · ' : '' }}{{ item.id }}
            </option>
          </select>
        </label>
        <template v-if="model(target)">
          <label>
            {{ l(slotEs, slotEn) }}
            <select
              :aria-label="l(slotEs, slotEn)"
              :value="pending[target] ? '' : settings[target]?.material"
              @change="bind(target, $event)"
            >
              <option disabled value="">{{ l('Elige un material', 'Choose a material') }}</option>
              <option v-for="slot in available(target)" :key="slot.id" :value="slot.id">
                #{{ slot.id.slice(9) }} · {{ slot.name || l('Sin nombre', 'Unnamed') }}
              </option>
            </select>
          </label>
          <small v-if="!available(target).length" role="status">{{
            l('No hay materiales compatibles disponibles.', 'No compatible materials available.')
          }}</small>
          <small v-else-if="pending[target] && settings[target]" role="status">{{
            l(
              'Elige un material para sustituir el anterior.',
              'Choose a material to replace the previous one.',
            )
          }}</small>
          <small v-else-if="target === 'dome'">{{
            l(
              'La cúpula seleccionada se oculta para mostrar el cielo animado.',
              'The selected dome is hidden to show the animated sky.',
            )
          }}</small>
          <small v-else>{{
            l(
              'Elige una superficie horizontal. Los reflejos planos añaden otro renderizado.',
              'Choose a horizontal surface. Planar reflections require an extra render pass.',
            )
          }}</small>
        </template>
        <template v-if="target === 'water' && settings.water && !pending.water">
          <label v-for="[key, waterEs, waterEn, min, max] in waterFields" :key="key" class="scalar">
            {{ l(waterEs, waterEn) }}
            <input
              type="number"
              :min="min"
              :max="max"
              step="any"
              :value="settings.water[key]"
              @change="changeNumber($event, key)"
            />
          </label>
          <label>
            {{ l('Reflejos', 'Reflections') }}
            <select
              :aria-label="l('Reflejos', 'Reflections')"
              :value="settings.water.reflection"
              @change="reflect"
            >
              <option value="sky">{{ l('Cielo', 'Sky') }}</option>
              <option value="planar">{{ l('Planos', 'Planar') }}</option>
            </select>
          </label>
        </template>
      </div>
      <button @click="reset">{{ l('Restablecer exterior', 'Reset outdoors') }}</button>
    </template>
  </section>
</template>

<style scoped>
.outdoors {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
  padding: 10px 0;
  border-block: 1px solid var(--line);
}
.target {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
select {
  display: block;
  width: 100%;
  margin-top: 4px;
}
.toggle,
.scalar {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
}
.scalar {
  justify-content: space-between;
  overflow-wrap: anywhere;
}
.scalar input {
  width: min(82px, 47%);
  flex: none;
  color: var(--text);
}
@media (max-width: 900px), (pointer: coarse) {
  .target { gap: 6px }
  input[type='number'], select, button, .toggle { min-height: 40px }
}
</style>

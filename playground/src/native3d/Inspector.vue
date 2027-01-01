<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDown, ChevronLeft, ChevronRight, DiamondMinus, DiamondPlus, RotateCcw, Trash2 } from '@lucide/vue'
import { camera, descendants, editable, marks, pose, replace, setShot, title, toggleKey, transform,
  type Item, type Key, type Model, type Shot, type Transform, type Vec3 } from './model.ts'

const props = defineProps<{ model: Model; id: string; time: number; autoKey: boolean; es: boolean; disabled: boolean }>()
const emit = defineEmits<{ select: [id: string]; edit: [model: Model, select?: string]; seek: [time: number]; error: [message: string] }>()
const l = (es: string, en: string) => props.es ? es : en
const item = computed(() => props.model.objects.find(o => o.id === props.id))
const children = computed(() => descendants(props.model, props.id))
const groups = computed(() => props.model.objects.filter(o => o.kind === 'group' && !children.value.has(o.id)))
const value = computed(() => item.value && pose(item.value, props.time))
const shot = computed(() => camera(props.model, props.time))
const track = computed(() => marks(props.model, props.id))
const key = computed(() => item.value?.keys?.find(k => k.at === props.time))
const atKey = computed(() => track.value.some(k => k.at === props.time))
const previous = computed(() => track.value.findLast(k => k.at < props.time))
const next = computed(() => track.value.find(k => k.at > props.time))
const canEdit = computed(() => editable(props.model, props.id, props.time, props.autoKey))
const canToggle = computed(() => atKey.value ? !!item.value || track.value.length > 1 : editable(props.model, props.id, props.time, true))
const removeTitle = computed(() => children.value.size === 1 ? l('Eliminar objeto', 'Delete object') : l('Mueve los objetos fuera del grupo para eliminarlo', 'Move children out before deleting the group'))
const axes = ['X', 'Y', 'Z'] as const
type VectorField = keyof Transform | 'from' | 'to'
const vectors = computed<{ field: VectorField; label: string; data: Vec3 }[]>(() => {
  if (!value.value) return [
    { field: 'from', label: l('Posición de cámara', 'Camera position'), data: shot.value.from },
    { field: 'to', label: l('Objetivo', 'Target'), data: shot.value.to },
  ]
  const position = { field: 'position' as const, label: l('Posición', 'Position'), data: value.value.position }
  return item.value?.kind === 'light' ? [position] : [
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
  { name: 'roughness', label: l('Rugosidad', 'Roughness'), fallback: .6 },
  { name: 'metalness', label: l('Metalizado', 'Metalness'), fallback: 0 },
] as const)

function patch(changes: Partial<Item>) {
  const updated = { ...item.value!, ...changes }
  if (!updated.parent) delete updated.parent
  if (!updated.name) delete updated.name
  emit('edit', replace(props.model, updated))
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
  emit('error', l('El valor debe estar entre', 'Enter a value between') + ' ' + input.min + l(' y ', ' and ') + input.max)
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
  if (children.value.size !== 1 || !item.value) return
  emit('edit', { ...props.model, objects: props.model.objects.filter(o => o !== item.value) }, item.value.parent ?? '')
}
function onEnter(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement && ['number', 'text'].includes(event.target.type)) event.target.blur()
}
</script>

<template>
  <section class="panel native-inspector" :aria-label="l('Inspector 3D', '3D inspector')" @keydown.enter="onEnter">
    <header v-if="item">
      <input class="title" type="text" maxlength="100" :aria-label="l('Nombre del objeto', 'Object name')" :value="title(item, es)" :disabled="disabled"
        @change="patch({ name: ($event.target as HTMLInputElement).value.trim() })">
      <button class="icon" :title="removeTitle" :aria-label="removeTitle" :disabled="disabled || children.size > 1" @click="remove"><Trash2 /></button>
    </header>
    <header v-else><h2>{{ id === '' ? l('Cámara', 'Camera') : l('Iluminación', 'Lighting') }}</h2></header>

    <template v-if="item || id === ''">
      <div class="native-keys">
        <button class="icon" :disabled="!previous || disabled" :aria-label="l('Clave anterior', 'Previous key')" @click="emit('seek', previous!.at)"><ChevronLeft /></button>
        <button :disabled="disabled || !canToggle" @click="emit('edit', toggleKey(model, id, time))">
          <DiamondMinus v-if="atKey" /><DiamondPlus v-else />
          {{ atKey ? l('Quitar clave', 'Remove key') : l('Añadir clave', 'Add key') }}
        </button>
        <button class="icon" :disabled="!next || disabled" :aria-label="l('Clave siguiente', 'Next key')" @click="emit('seek', next!.at)"><ChevronRight /></button>
        <output>{{ (time / 1000).toFixed(2) }} s</output>
      </div>
      <label v-if="key" class="prop-row">{{ l('Interpolación', 'Interpolation') }}
        <select :aria-label="l('Interpolación', 'Interpolation')" :disabled="disabled" :value="key.interpolation ?? 'linear'" @change="interpolation(($event.target as HTMLSelectElement).value as Key['interpolation'])">
          <option value="linear">{{ l('Lineal', 'Linear') }}</option><option value="smooth">{{ l('Suave', 'Smooth') }}</option><option value="hold">{{ l('Mantener', 'Hold') }}</option>
        </select>
      </label>
      <p v-if="!canEdit" class="hint">{{ canToggle ? l('Añade una clave o activa Auto para editar aquí.', 'Add a key or enable Auto to edit here.') : l('Se alcanzó el límite de claves.', 'Key limit reached.') }}</p>

      <details open>
        <summary><ChevronDown /><h3>{{ item ? l('Transformación local', 'Local transform') : l('Encuadre', 'Framing') }}</h3></summary>
        <label v-if="item && groups.length" class="prop-row">{{ l('Grupo', 'Parent') }}
          <select :aria-label="l('Grupo', 'Parent')" :title="l('Conserva las coordenadas locales al cambiar de grupo', 'Changing parent preserves local coordinates')"
            :value="item.parent ?? ''" :disabled="disabled" @change="patch({ parent: ($event.target as HTMLSelectElement).value })">
            <option value="">{{ l('Escena', 'Scene') }}</option>
            <option v-for="group in groups" :key="group.id" :value="group.id">{{ title(group, es) }}</option>
          </select>
        </label>
        <fieldset v-for="row in vectors" :key="row.field" :disabled="disabled || !canEdit">
          <legend>{{ row.label }}</legend>
          <div class="coordinates">
            <label v-for="(name, i) in axes" :key="name">
              <span>{{ name }}</span>
              <input type="number" :aria-label="row.label + ' ' + name" :value="pretty(row.data[i]!)"
                :min="row.field === 'scale' ? .001 : -1e6" :max="row.field === 'scale' ? 1000 : 1e6" step="any"
                @change="axis($event, row.field, row.data, i)">
            </label>
          </div>
        </fieldset>
        <button v-if="item" class="reset" :disabled="disabled || !canEdit" @click="updatePose({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })">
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

    <details v-if="item && item.kind !== 'group'" open>
      <summary><ChevronDown /><h3>{{ item.kind === 'light' ? l('Luz puntual', 'Point light') : l('Material', 'Material') }}</h3></summary>
      <label class="prop-row">{{ l('Color', 'Color') }}<input type="color" :disabled="disabled" :value="item.color ?? (item.kind === 'light' ? '#ffffff' : '#d6c7ad')" @change="patch({ color: ($event.target as HTMLInputElement).value })"></label>
      <label v-if="item.kind === 'light'" class="prop-row">{{ l('Intensidad', 'Intensity') }}
        <input type="number" min="0" max="100" step="1" :value="item.intensity ?? 15" :disabled="disabled"
          @change="numeric($event, item.intensity ?? 15, intensity => patch({ intensity }))">
      </label>
      <template v-else>
        <label v-for="m in material" :key="m.name" class="prop-row">{{ m.label }}
          <input type="number" min="0" max="1" step=".05" :value="item.material?.[m.name] ?? m.fallback" :disabled="disabled"
            @change="numeric($event, item.material?.[m.name] ?? m.fallback, n => patch({ material: { ...item!.material, [m.name]: n } }))">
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
    </template>
  </section>
</template>

<style scoped>
.native-inspector > * { flex: none }
.native-inspector header { padding-bottom: 6px }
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

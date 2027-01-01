<script setup lang="ts">
import { useCanvasWorkspace } from './native3d/useWorkspace.ts'
import { t, locale, type Message } from './i18n.ts'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowLeft, BringToFront, ChevronDown, Settings2, FileCode2, Eye, EyeOff, Copy, Link, Plus, SendToBack, Trash2, Unlink, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { motionDelay, DEFAULT_MOTION_EASING, easings, type MotionStop, type MotionValue } from '../../src/index.ts'
import MotionMarkers from './MotionMarkers.vue'
import Curve from './Curve.vue'
import KeyframeEditor from './KeyframeEditor.vue'
import { useKeyframes } from './keyframes.ts'
import Effects from './Effects.vue'
import Variants from './Variants.vue'
import { variantControls, variantFor } from '../../src/core/variants.ts'
import { layoutFor } from '../../src/core/layout.ts'
import GroupLayout from './GroupLayout.vue'
import LayoutScope from './LayoutScope.vue'
import Field from './Field.vue'
import JsonField from './JsonField.vue'
import PropertyControls from './PropertyControls.vue'
import { labelOf } from './colors.ts'
import { shortenStyles } from './commands.ts'
import { fromText, toText } from './json.ts'
import type { Studio } from './studio.ts'

const emit = defineEmits<{ declaration: [component: string, name: string] }>()
const { studio, view } = defineProps<{ studio: Studio; view: 'design' | 'motion' }>()
const { layout: document, selection, run } = studio
const native = useCanvasWorkspace()

const { scene, layer, markers, motion, point, member, inspectMember, time, lanes } = useKeyframes(studio)
const widthLimit = computed(() => {
  const doc = studio.document.value
  const source = doc.scenes.find(row => row.id === selection.scene)?.layers.find(row => row.id === selection.layer)
  return source && layoutFor(source, doc).width
})
const picked = computed(() => studio.objects.current?.id)
const layerControls = computed(() => Object.fromEntries(Object.entries(controls.value).filter(([, control]) => !control.object)))
const objectControls = computed(() => Object.fromEntries(Object.entries(controls.value).filter(([, control]) => control.object && control.object === picked.value)))
// Also expose hidden or unmounted objects so an override that hides its own target can be reset.
const otherControls = computed(() => Object.fromEntries(Object.entries(controls.value).filter(([, control]) => control.object && control.object !== picked.value)))
const showOthers = ref(false)
const controls = computed(() => {
  const row = layer.value
  if (!row) return {}
  const preset = row.variant && variantFor(document.value.variants, row, studio.sampleFor(selection.scene))
  return variantControls(document.value.components[row.component]?.controls, preset || undefined) ?? {}
})
const extraProps = computed(() => Object.fromEntries(Object.entries(layer.value?.props ?? {}).filter(([name]) => !Object.hasOwn(controls.value, name))))
const signal = computed(() => (typeof scene.value?.start === 'object' ? scene.value.start : undefined))
const targets = computed(() => {
  const source = document.value.components[layer.value?.component ?? '']?.source ?? ''
  return ['root', ...new Set([...source.matchAll(/\sdata-motion="([^"]+)"/g)].map(match => match[1]!))]
})

const curves = [...easings, 'spring(0.5)', 'steps(6)', 'cubic-bezier(.2, .8, .2, 1)']
const alignments = computed<Array<[string, string]>>(() => [['', t('Llenar')], ['start', t('Inicio')], ['center', t('Centro')], ['end', t('Final')]])
const target = ref('root')
watch(() => studio.objects.current?.id, id => {
  target.value = id && targets.value.includes(id) ? id : 'root'
}, { immediate: true })
const propName = ref('')
const propertyName = ref('')

const updateDocument = (changes: object) => run('update_document', { changes })
const updateScene = (changes: object, index?: number) => run('update_scene', { scene: scene.value!.id, changes, index })
const updateLayer = (changes: object, index?: number) => run('update_layer', { scene: scene.value!.id, layer: layer.value!.id, changes, index })
const motionStart = computed(() => (layer.value?.start ?? 0) + (motion.value ? motionDelay(motion.value, markers.value) : 0))
const baseTime = computed(() => motionStart.value - (motion.value?.delay ?? 0))
function linkMarker(key: string) {
  const base = (layer.value?.start ?? 0) + (markers.value.get(key) ?? 0)
  updateMotion({ marker: key || null, delay: Math.max(0, motionStart.value - base) })
}
const updateMotion = (changes: object) => run('update_motion', { scene: scene.value!.id, layer: layer.value!.id, index: selection.motion, changes })
const place = () => ({ scene: scene.value!.id, layer: layer.value!.id })

function setStart(type: string) {
  updateScene({ start: type === 'signal' ? { signal: 'evento' } : type })
}

function setSequence(included: boolean) {
  const rest = (document.value.sequence?.scenes ?? []).filter(id => id !== scene.value!.id)
  run('set_sequence', { scenes: included ? [...rest, scene.value!.id] : rest, loop: document.value.sequence?.loop })
}

const binding = (value: unknown) => (value && typeof value === 'object' && '$from' in value ? value as { $from: string; default?: unknown } : undefined)

function linkProp(name: string, value: unknown, linked: boolean) {
  updateLayer({ props: { [name]: linked ? { $from: name, default: value } : (binding(value)?.default ?? '') } })
}

async function addPreset(kind: string, effect: string) {
  const chosen = targets.value.includes(target.value) ? target.value : 'root'
  const index = layer.value!.motions?.length ?? 0
  if (await run('add_motion', { ...place(), preset: { kind, effect, options: chosen === 'root' ? {} : { target: chosen, ...(kind !== 'emphasize' && { spread: 150 }) } } })) await run('select', { ...place(), motion: index })
}

const isColor = (name: string, value: unknown) => typeof value === 'string' && (/^#[\da-f]{3,8}$/i.test(value) || /^(rgb|hsl|oklch)a?\(/.test(value) || /colou?r$/i.test(name))
const propNames: Partial<Record<string, Message>> = {
  accent: 'Acento', frequency: 'Frecuencia', ink: 'Tinta', paper: 'Papel', muted: 'Secundario', label: 'Etiqueta', name: 'Nombre', title: 'Título', text: 'Texto', detail: 'Detalle', role: 'Cargo', gift: 'Regalo', count: 'Cantidad',
  value: 'Valor', goal: 'Objetivo', home: 'Local', away: 'Visitante', points: 'Puntos', minute: 'Minuto', seconds: 'Segundos', items: 'Textos', rows: 'Filas', bars: 'Barras', unit: 'Unidad', lines: 'Líneas', size: 'Tamaño', color: 'Color', from: 'Desde', to: 'Hasta', line: 'Línea', stops: 'Estaciones', number: 'Número', subtitle: 'Subtítulo',
}
const translated = (key: Message | undefined, fallback: string) => key ? t(key) : fallback
const nameOf = (name: unknown) => translated(propNames[String(name)], String(name))
const isNumber = (value: unknown) => typeof value === 'number'
const isJsonProp = (value: unknown) => typeof value === 'boolean' || (value !== null && typeof value === 'object')
const propContext = computed(() => `${studio.projectRevision.value}/${selection.scene}/${selection.layer}`)
/** Moves the layer against one side, or the centre, of the canvas. */
function align(axis: 'x' | 'y', at: number) {
  const size = axis === 'x' ? 'width' : 'height'
  const cross = axis === 'x' ? 'height' : 'width'
  const row = layer.value!
  const length = row[size] ?? document.value[size]
  const other = row[cross] ?? document.value[cross]
  // Rotation and scale act around the centre of the original box.
  const radians = (row.rotate ?? 0) * Math.PI / 180
  const span = (row.scale ?? 1) * (length * Math.abs(Math.cos(radians)) + other * Math.abs(Math.sin(radians)))
  const center = document.value[size] * at + span * (0.5 - at)
  updateLayer({ [axis]: Math.round(center - length / 2) })
}
const alignButtons = [['x', 0, 'Alinear a la izquierda', AlignStartVertical], ['x', 0.5, 'Centrar en horizontal', AlignCenterVertical], ['x', 1, 'Alinear a la derecha', AlignEndVertical], ['y', 0, 'Alinear arriba', AlignStartHorizontal], ['y', 0.5, 'Centrar en vertical', AlignCenterHorizontal], ['y', 1, 'Alinear abajo', AlignEndHorizontal]] as const
const preview = (changes: object) => studio.place(scene.value!.id, layer.value!.id, { ...layer.value!, ...changes })
const names: Partial<Record<string, Message>> = { root: 'Toda la capa' }
const shownProperties: Partial<Record<string, Message>> = { x: 'Horizontal', y: 'Vertical', opacity: 'Opacidad', scale: 'Escala', rotate: 'Giro', clipPath: 'Recorte', draw: 'Trazo', blur: 'Desenfoque', scaleX: 'Ancho', scaleY: 'Alto' }
const summaryOf = (properties: object) => Object.keys(properties).map(name => translated(shownProperties[name], name)).join(', ')

const stopOf = (stop: MotionValue | MotionStop): MotionStop => (typeof stop === 'object' ? stop : { value: stop })
function setStops(name: string, stops: Array<MotionValue | MotionStop> | null) {
  const { [name]: _, ...rest } = motion.value!.properties
  updateMotion({ properties: stops ? { ...motion.value!.properties, [name]: stops } : rest })
}
function addProperty(event: Event) {
  const track = view === 'motion'
  const field = track ? propertyName : propName
  const name = field.value.trim()
  if (!name) return
  const properties = track ? motion.value!.properties : layer.value!.props
  if ((properties && Object.hasOwn(properties, name)) || (!track && Object.hasOwn(controls.value, name))) {
    const form = event.currentTarget as HTMLFormElement
    const row = form.parentElement!.querySelector(`[data-property="${CSS.escape(name)}"]`)
    row?.querySelector<HTMLElement>(track ? '.stop input:nth-child(2)' : 'input:not([tabindex="-1"]), textarea')?.focus()
    studio.error.value = t('Ya existe la propiedad {name}', { name })
  } else if (track) setStops(name, [0, 1])
  else updateLayer({ props: { [name]: '' } })
  field.value = ''
}
function setStop(name: string, index: number, changes: Partial<Record<keyof MotionStop, unknown>>) {
  const stops = [...motion.value!.properties[name]!]
  const stop = Object.fromEntries(Object.entries({ ...stopOf(stops[index]!), ...changes }).filter(([, value]) => value !== null)) as unknown as MotionStop
  stops[index] = Object.keys(stop).length === 1 ? stop.value : stop
  setStops(name, stops)
}
</script>

<template>
  <section v-if="layer && scene && view === 'motion' && motion" class="panel" :aria-label="t('Movimiento')">
    <header>
      <button class="icon" :aria-label="t('Volver a los movimientos')" :title="t('Volver')" @click="run('select', { scene: scene.id, layer: layer.id })"><ArrowLeft /></button>
      <h2>{{ motion.name ?? motion.channel ?? translated(names[motion.target ?? 'root'], motion.target ?? 'root') }}</h2>
      <button class="icon" :aria-label="t('Eliminar movimiento')" :title="t('Eliminar movimiento')" @click="run('remove_motion', { ...place(), index: selection.motion })"><Trash2 /></button>
    </header>
    <KeyframeEditor v-if="point" :studio="studio" />
    <div v-else class="easing">
      <Curve :ease="motion.ease" />
      <Field :label="t('Curva')" :list="curves" :value="motion.ease" :placeholder="DEFAULT_MOTION_EASING" @change="updateMotion({ ease: $event })" />
      <div class="chips"><button v-for="curve in ['outExpo', 'inOutQuart', 'outBack', 'spring(0.5)', 'linear']" :key="curve" :aria-pressed="motion.ease === curve" :title="curve" :aria-label="t('Curva {curve}', { curve })" @click="updateMotion({ ease: curve })"><Curve :ease="curve" /></button></div>
    </div>
    <div class="grid">
      <Field v-if="!motion.channel" :label="t('Elemento')" type="select" :value="motion.target ?? 'root'" :options="[...new Set([...targets, motion.target ?? 'root'])].map(name => [name, translated(names[name], name)])" @change="updateMotion({ target: $event })" />
      <Field :label="t('Momento')" type="select" :value="String(motion.at ?? 'start')" :options="[['start', t('Entrada')], ['end', t('Salida')], ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => [String(n), t('Paso {step}', { step: n })] as [string, string])]" @change="updateMotion({ at: Number($event) || $event, ...(motion.marker ? { marker: null } : {}) })" />
      <template v-if="!motion.at || motion.at === 'start'">
        <Field :label="t('Inicio del movimiento')" type="number" unit="ms" :step="1" :min="baseTime" :value="motionStart" @change="updateMotion({ delay: Math.max(0, ($event ?? baseTime) - baseTime) })" />
        <Field v-if="markers.size" :label="t('Marcador de inicio')" type="select" :value="motion.marker ?? ''" :options="[['', t('Inicio de capa')], ...markers.keys()]" @change="linkMarker($event)" />
      </template>
      <Field :label="t('Retraso')" unit="ms" type="number" :min="0" :step="50" :value="motion.delay" placeholder="0" @change="updateMotion({ delay: $event })" />
      <Field :label="t('Duración')" unit="ms" type="number" :min="0" :step="50" :value="motion.duration" @change="updateMotion({ duration: $event })" />
      <Field :label="t('Escalonado')" unit="ms" type="number" :min="0" :step="50" :value="motion.spread" placeholder="0" @change="updateMotion({ spread: $event })" />
      <Field :label="t('Empezar por')" type="select" :value="motion.spreadFrom ?? 'first'" :options="[['first', t('El primero')], ['last', t('El último')], ['center', t('El centro')]]" @change="updateMotion({ spreadFrom: $event })" />
      <template v-if="lanes.length && motion.elements && motion.elements > 1 && motion.spread">
        <Field :label="t('Elemento del desfase')" type="slider" :min="1" :max="motion.elements" :step="1" :value="member + 1"
          @input="inspectMember(Number($event))" @change="inspectMember($event)" />
        <output aria-live="polite">{{ t('Elemento {index} · {time} ms', { index: member + 1, time: +time(0).toFixed(2) }) }}</output>
      </template>
      <Field :label="t('Repetir')" :value="motion.repeat" placeholder="1" :list="['infinite', '2', '3']" @change="updateMotion({ repeat: Number($event) || $event })" />
      <Field :label="t('Ida y vuelta')" type="checkbox" :value="motion.alternate" @change="updateMotion({ alternate: $event })" />
    </div>
    <MotionMarkers :key="layer.id" :studio="studio" :layer="layer" />
    <h3>{{ t('Fotogramas') }}</h3>
    <div v-for="(stops, name) in motion.properties" :key="name" class="keys" :data-property="name">
      <header><b>{{ translated(shownProperties[name], String(name)) }}</b><code v-if="shownProperties[name]">{{ name }}</code><button class="icon" :aria-label="t('Añadir valor a {name}', { name: String(name) })" :title="t('Añadir valor')" @click="setStops(String(name), [...stops, stopOf(stops.at(-1)!).value])"><Plus /></button><button class="icon" :aria-label="t('Eliminar {name}', { name: String(name) })" :title="t('Eliminar propiedad')" @click="setStops(String(name), null)"><Trash2 /></button></header>
      <div v-for="(stop, i) in stops" :key="i" class="stop">
        <input :aria-label="t('Posición de {name} {index}', { name: String(name), index: i + 1 })" type="number" min="0" max="1" step="0.05" :placeholder="(i / Math.max(1, stops.length - 1)).toFixed(2)" :value="stopOf(stop).offset" @change="setStop(String(name), i, { offset: ($event.target as HTMLInputElement).value === '' ? null : Number(($event.target as HTMLInputElement).value) })">
        <input :aria-label="`${name} ${i + 1}`" :value="stopOf(stop).value" @change="setStop(String(name), i, { value: fromText(($event.target as HTMLInputElement).value) })">
        <button class="icon" :disabled="stops.length < 3" :aria-label="t('Quitar {name} {index}', { name: String(name), index: i + 1 })" :title="t('Quitar')" @click="setStops(String(name), stops.filter((_, n) => n !== i))"><X /></button>
      </div>
    </div>
    <form class="adder" @submit.prevent="addProperty">
      <input v-model="propertyName" required :aria-label="t('Propiedad nueva')" list="properties" :placeholder="t('Otra propiedad CSS')">
      <datalist id="properties"><option v-for="name in ['x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'opacity', 'blur', 'draw', 'radial', 'color', 'background-color', 'border-radius', 'letter-spacing', 'font-stretch', 'clipPath']" :key="name" :value="name" /></datalist>
      <button class="icon" :aria-label="t('Añadir propiedad')" :title="t('Añadir propiedad')"><Plus /></button>
    </form>
  </section>

  <section v-else-if="layer && scene && view === 'motion'" class="panel" :aria-label="t('Movimientos')">
    <h3 v-if="layer.motions?.length">{{ t('Movimientos de la capa') }}</h3>
    <div class="motions">
      <button v-for="(item, i) in layer.motions" :key="i" :class="{ exit: item.at === 'end', step: typeof item.at === 'number' }" @click="run('select', { ...place(), motion: i })">
        <Curve :ease="item.ease" /><span><b>{{ item.name ?? item.channel ?? translated(names[item.target ?? 'root'], item.target ?? 'root') }}</b>{{ summaryOf(item.properties) }}</span><small>{{ item.at === 'end' ? t('Salida') : typeof item.at === 'number' ? t('Paso {step}', { step: item.at }) : `${motionDelay(item, markers)} ms` }}</small>
      </button>
    </div>
    <MotionMarkers :key="layer.id" :studio="studio" :layer="layer" />
    <h3>{{ t('Añadir un efecto') }}</h3>
    <Field v-if="targets.length > 1" :label="t('Elemento')" type="select" :value="target" :options="targets.map(name => [name, translated(names[name], name)])" @change="target = $event" />
    <Effects @add="addPreset" />
  </section>

  <section v-else-if="layer && scene" class="panel" :aria-label="t('Capa')">
    <header>
      <i class="label" :style="{ '--label': labelOf(scene, layer.id) }" />
      <input class="title" :aria-label="t('Nombre de la capa')" :value="layer.name ?? layer.id" @change="updateLayer({ name: ($event.target as HTMLInputElement).value || null })">
      <button class="icon" :aria-label="t('Duplicar capa')" :title="t('Duplicar (Ctrl D)')" @click="run('duplicate_layer', place())"><Copy /></button>
      <button class="icon" :aria-label="t('Eliminar capa')" :title="t('Eliminar (Supr)')" @click="run('remove_layer', place())"><Trash2 /></button>
    </header>
    <button v-if="studio.objects.current" class="picked-object" :title="t('Volver') + ' (Esc)'" @click="studio.objects.up()">
      <ArrowLeft />{{ studio.objects.current.name }}
    </button>
    <PropertyControls @declaration="emit('declaration', layer.component, $event)" v-if="Object.keys(objectControls).length" :key="propContext + '/' + picked" :studio="studio" :scene="scene.id" :layer="layer" :controls="objectControls" />
    <details v-if="Object.keys(otherControls).length" @toggle="showOthers = ($event.target as HTMLDetailsElement).open">
      <summary><h3>{{ t(picked ? 'Otros objetos' : 'Objetos') }}</h3><ChevronDown /></summary>
      <PropertyControls @declaration="emit('declaration', layer.component, $event)" v-if="showOthers" :key="propContext + '/' + picked" :studio="studio" :scene="scene.id" :layer="layer" :controls="otherControls" />
    </details>
    <button v-if="native.panel.value" @click="native.enter">{{ locale === 'es' ? 'Editar objetos en 3D' : 'Edit objects in 3D' }}</button>
    <details v-else open>
      <summary><h3>{{ t('Contenido') }}</h3><ChevronDown /></summary>
      <PropertyControls @declaration="emit('declaration', layer.component, $event)" v-if="Object.keys(layerControls).length" :key="propContext" :studio="studio" :scene="scene.id" :layer="layer" :controls="layerControls" />
      <p v-if="!Object.keys(controls).length && !Object.keys(extraProps).length" class="hint">{{ t('El componente no recibe propiedades.') }}</p>
      <div v-for="(value, name) in extraProps" :key="`${propContext}/${name}`" class="prop" :data-property="name" :class="{ linked: binding(value), compact: !binding(value) && (isColor(String(name), value) || isNumber(value)) }">
        <Field v-if="binding(value)" :label="t('{name}: dato de la señal', { name: nameOf(name) })" :value="binding(value)!.$from" @change="$event && updateLayer({ props: { [name]: { ...binding(value), $from: $event } } })" />
        <template v-if="binding(value)">
          <JsonField v-if="isJsonProp(binding(value)!.default)" :label="t('Si falta')" :value="binding(value)!.default" @change="updateLayer({ props: { [name]: { $from: binding(value)!.$from, default: $event } } })" />
          <Field v-else :label="t('Si falta')" :value="toText(binding(value)!.default)" @change="updateLayer({ props: { [name]: { $from: binding(value)!.$from, default: fromText($event ?? '') } } })" />
        </template>
        <JsonField v-else-if="isJsonProp(value)" :label="nameOf(name)" :value="value" @change="updateLayer({ props: { [name]: $event } })" />
        <Field v-else :label="nameOf(name)" :type="isColor(String(name), value) ? 'color' : isNumber(value) ? 'number' : 'text'" :value="toText(value)" @change="updateLayer({ props: { [name]: typeof value === 'string' ? String($event ?? '') : typeof value === 'number' ? ($event ?? 0) : fromText(String($event ?? '')) } })" />
        <span class="tools">
          <button class="icon" :aria-label="t('Ver declaración de {name}', { name: String(name) })" :title="t('Ver declaración de {name}', { name: String(name) })" @click="emit('declaration', layer.component, String(name))"><FileCode2 /></button>
          <button class="icon" :aria-pressed="!!binding(value)" :aria-label="t(binding(value) ? 'Usar un valor fijo en {name}' : 'Enlazar {name}', { name: String(name) })" :title="binding(value) ? t('Usar un valor fijo') : t('Leer el dato de la señal')" @click="linkProp(String(name), value, !binding(value))"><Unlink v-if="binding(value)" /><Link v-else /></button>
          <button class="icon" :aria-label="t('Eliminar la propiedad {name}', { name: String(name) })" :title="t('Eliminar propiedad')" @click="updateLayer({ props: { [name]: null } })"><X /></button>
        </span>
      </div>
      <form class="adder" @submit.prevent="addProperty"><input v-model="propName" required :aria-label="t('Nombre de la propiedad')" :placeholder="t('Otra propiedad')"><button class="icon" :aria-label="t('Añadir propiedad')" :title="t('Añadir propiedad')"><Plus /></button></form>
    </details>
    <details open>
      <summary><h3>{{ t('Posición') }}</h3><ChevronDown /></summary>
      <LayoutScope :studio="studio" :layer="layer" />
      <div class="buttons alignment"><button v-for="[axis, at, title, icon] in alignButtons" :key="title" class="icon" :aria-label="t(title)" :title="t(title)" @click="align(axis, at)"><component :is="icon" /></button><i class="gap" />
        <button class="icon" :aria-label="t('Traer adelante')" :title="t('Traer adelante')" :disabled="scene.layers.at(-1) === layer" @click="updateLayer({}, scene.layers.indexOf(layer) + 1)"><BringToFront /></button>
        <button class="icon" :aria-label="t('Enviar atrás')" :title="t('Enviar atrás')" :disabled="scene.layers[0] === layer" @click="updateLayer({}, scene.layers.indexOf(layer) - 1)"><SendToBack /></button>
      </div>
      <div class="grid bounds">
        <Field label="X" type="number" :value="layer.x" placeholder="0" @change="updateLayer({ x: $event })" />
        <Field label="Y" type="number" :value="layer.y" placeholder="0" @change="updateLayer({ y: $event })" />
        <Field :label="layer.fitContent ? t('Ancho máximo') : t('Ancho')" type="number" :min="0" :value="layer.fitContent ? widthLimit : layer.width" :placeholder="document.width" @change="updateLayer({ width: $event })" />
        <output v-if="layer.fitContent">{{ Math.round(layer.width ?? document.width) }} × {{ Math.round(layer.height ?? document.height) }} px</output>
        <Field v-else :label="t('Alto')" type="number" :min="0" :value="layer.height" :placeholder="document.height" @change="updateLayer({ height: $event })" />
      </div>
      <Field :label="t('Ajustar al contenido')" type="checkbox" :value="layer.fitContent" @change="updateLayer({ fitContent: !!$event })" />
      <Field :label="t('Escala')" type="slider" :min="0" :max="3" :step="0.01" :value="layer.scale" placeholder="1" @input="preview({ scale: $event })" @change="updateLayer({ scale: $event })" />
      <Field :label="t('Rotación')" type="slider" :min="-180" :max="180" :step="1" :value="layer.rotate" placeholder="0" @input="preview({ rotate: $event })" @change="updateLayer({ rotate: $event })" />
      <Field :label="t('Opacidad')" type="slider" :min="0" :max="1" :step="0.01" :value="layer.opacity" placeholder="1" @input="preview({ opacity: $event })" @change="updateLayer({ opacity: $event })" />
    </details>
    <Variants v-if="Object.keys(controls).length" :key="propContext" :studio="studio" :scene="scene.id" :layer="layer" />
    <GroupLayout :studio="studio" :scene="scene" :layer="layer" />
    <details>
      <summary><h3>{{ t('Tiempo y componente') }}</h3><ChevronDown /></summary>
      <div class="grid">
        <Field :label="t('Aparece')" unit="ms" type="number" :min="0" :step="100" :value="layer.start" placeholder="0" @change="updateLayer({ start: $event })" />
        <Field :label="t('Desaparece')" unit="ms" type="number" :min="0" :step="100" :value="layer.end" :placeholder="t('Al cerrar')" @change="updateLayer({ end: $event })" />
        <Field :label="t('Contenido horizontal')" type="select" :value="layer.justify" :options="alignments" @change="updateLayer({ justify: $event })" />
        <Field :label="t('Contenido vertical')" type="select" :value="layer.align" :options="alignments" @change="updateLayer({ align: $event })" />
        <Field v-if="!native.panel.value" :label="t('Componente')" type="select" :value="layer.component" :options="Object.keys(document.components).filter(name => name !== 'Stage3D' || !native.installed.value)" @change="updateLayer({ component: $event })" />
        <Field label="Id" :value="layer.id" @change="$event && updateLayer({ id: $event })" />
      </div>
    </details>
  </section>

  <section v-else-if="view === 'motion'" class="panel"><p class="hint">{{ t('Selecciona una capa para animarla.') }}</p></section>

  <section v-else-if="scene" class="panel" :aria-label="t('Escena')">
    <header>
      <input class="title" :aria-label="t('Nombre de la escena')" :value="scene.name ?? scene.id" @change="updateScene({ name: ($event.target as HTMLInputElement).value || null })">
      <button class="icon" :aria-label="t('Duplicar escena')" :title="t('Duplicar')" @click="run('duplicate_scene', { scene: scene.id })"><Copy /></button>
      <button class="icon" :aria-label="t('Eliminar escena')" :title="t('Eliminar')" @click="run('remove_scene', { scene: scene.id })"><Trash2 /></button>
    </header>
    <Field :label="t('Se abre')" type="select" :value="signal ? 'signal' : (scene.start as string ?? 'manual')" :options="[['manual', t('Desde la secuencia o a mano')], ['load', t('Al cargar')], ['signal', t('Con una señal')]]" @change="setStart" />
    <div v-if="signal" class="grid">
      <Field :label="t('Señal')" :value="signal.signal" @change="$event && updateScene({ start: { ...signal, signal: $event } })" />
      <Field :label="t('Solo si (JSON)')" :value="signal.where && JSON.stringify(signal.where)" placeholder="{ &quot;vip&quot;: true }" @change="updateScene({ start: { signal: signal.signal, ...($event && { where: fromText($event) }) } })" />
      <Field :label="t('Si ya está abierta')" type="select" :value="scene.overlap ?? 'replace'" :options="[['replace', t('Reemplazar')], ['queue', t('Poner en cola')], ['stack', t('Apilar')], ['ignore', t('Ignorar')]]" @change="updateScene({ overlap: $event })" />
      <Field :label="t('Límite')" type="number" :min="1" :value="scene.limit" placeholder="50" @change="updateScene({ limit: $event })" />
    </div>
    <div class="grid">
      <Field :label="t('Duración')" unit="ms" type="number" :min="16" :step="100" :value="scene.duration" :placeholder="t('Hasta cerrarla')" @change="updateScene({ duration: $event })" />
      <Field label="Id" :value="scene.id" @change="$event && updateScene({ id: $event })" />
    </div>
    <Field :label="t('Repetir en bucle')" type="checkbox" :value="scene.loop" @change="updateScene({ loop: $event })" />
    <Field :label="t('Incluir en la secuencia')" type="checkbox" :value="document.sequence?.scenes.includes(scene.id)" @change="setSequence(!!$event)" />
    <div class="scene-actions">
      <button @click="run('show_scene', { scene: scene.id })"><Eye />{{ t('Abrir') }}</button>
      <button @click="run('hide_scene', { scene: scene.id })"><EyeOff />{{ t('Cerrar') }}</button>
    </div>
    <button class="document-settings" @click="run('select')"><Settings2 />{{ t('Ajustes del documento') }}</button>
  </section>

  <section v-else class="panel" :aria-label="t('Documento')">
    <h3>{{ t('Documento') }}</h3>
    <Field :label="t('Nombre')" :value="document.name" @change="updateDocument({ name: $event })" />
    <Field :label="t('Fondo')" type="color" :value="document.background" :placeholder="t('Transparente')" @change="updateDocument({ background: $event })" />
    <div class="grid">
      <Field :label="t('Ancho')" type="number" :min="1" :value="document.width" @change="updateDocument({ width: $event })" />
      <Field :label="t('Alto')" type="number" :min="1" :value="document.height" @change="updateDocument({ height: $event })" />
    </div>
    <Field :label="t('Secuencia (ids separados por comas)')" :value="document.sequence?.scenes.join(', ')" @change="run('set_sequence', { scenes: ($event ?? '').split(',').map((id: string) => id.trim()).filter(Boolean), loop: document.sequence?.loop })" />
    <Field v-if="document.sequence" :label="t('Repetir la secuencia')" type="checkbox" :value="document.sequence.loop" @change="run('set_sequence', { scenes: document.sequence.scenes, loop: !!$event })" />
    <Field :label="t('CSS común')" type="area" :value="shortenStyles(document.styles)" @change="updateDocument({ styles: $event })" />
    <Field :label="t('Tema de WindRust')" type="area" :value="document.theme" placeholder="@theme { --color-brand: #f05; }" @change="updateDocument({ theme: $event })" />
  </section>
</template>

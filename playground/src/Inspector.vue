<script setup lang="ts">
import { t, type Message } from './i18n.ts'
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, ListTree, Diamond, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowLeft, BringToFront, ChevronDown, Settings2, Eye, EyeOff, Copy, Link, Plus, SendToBack, Trash2, Unlink, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { easings, exitLength, type MotionStop, type MotionValue } from '../../src/index.ts'
import Curve from './Curve.vue'
import Effects from './Effects.vue'
import Field from './Field.vue'
import { labelOf } from './colors.ts'
import { shortenStyles } from './commands.ts'
import { fromText, toText } from './json.ts'
import type { Studio } from './studio.ts'

const { studio, view } = defineProps<{ studio: Studio; view: 'design' | 'motion' }>()
const { document, selection, keyframe, run } = studio
const motionPanel = ref<HTMLElement>()
watch([keyframe, motionPanel], () => {
  // Preserve keyboard focus on the diamond for repeated arrow-key edits.
  const current = motionPanel.value?.querySelector('.stop.current')
  const group = current?.closest('details')
  if (group) group.open = true
  current?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })

const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const layer = computed(() => scene.value?.layers.find(row => row.id === selection.layer))
const motion = computed(() => (selection.motion === null ? undefined : layer.value?.motions?.[selection.motion]))
const signal = computed(() => (typeof scene.value?.start === 'object' ? scene.value.start : undefined))
const targets = computed(() => {
  const source = document.value.components[layer.value?.component ?? '']?.source ?? ''
  return ['root', ...new Set([...source.matchAll(/\sdata-motion="([^"]+)"/g)].map(match => match[1]!))]
})

const expanded = ref(false)
const currentProperty = computed(() => {
  const properties = motion.value?.properties ?? {}
  const selected = keyframe.value?.property
  return selected && properties[selected] ? selected : Object.keys(properties)[0]
})
const last = computed(() => (motion.value?.properties[currentProperty.value ?? '']?.length ?? 1) - 1)
const selectedIndex = (length: number) => Math.min(length - 1, keyframe.value?.index ?? 0)
function selectFrame(index: number, property = currentProperty.value) {
  const item = motion.value
  const row = layer.value
  if (!property || !item || !row) return
  const stops = item.properties[property]!
  const stop = stops[index]
  if (stop === undefined) return
  keyframe.value = { property, index }
  const end = row.end ?? scene.value?.duration
  if (typeof item.at === 'number' || (item.at === 'end' && end == null)) return
  const origin = item.at === 'end' ? end! - exitLength(row) : row.start ?? 0
  const offset = stopOf(stop).offset ?? index / Math.max(1, stops.length - 1)
  const time = origin + (item.delay ?? 0) + offset * item.duration
  if (time < (row.start ?? 0) || time > (end ?? Infinity)) return
  if (studio.state.value?.playing) run('pause')
  const cut = (time === row.end && time < (scene.value?.duration ?? Infinity)) || (offset === 1 && (item.repeat ?? 1) !== 1)
  run('seek', { scene: selection.scene, time: Math.max(row.start ?? 0, time - Number(cut)) })
}

const curves = [...easings, 'spring(0.5)', 'steps(6)', 'cubic-bezier(.2, .8, .2, 1)']
const alignments = computed<Array<[string, string]>>(() => [['', t('Llenar')], ['start', t('Inicio')], ['center', t('Centro')], ['end', t('Final')]])
const target = ref('root')
const propName = ref('')
const propertyName = ref('')

const updateDocument = (changes: object) => run('update_document', { changes })
const updateScene = (changes: object, index?: number) => run('update_scene', { scene: scene.value!.id, changes, index })
const updateLayer = (changes: object, index?: number) => run('update_layer', { scene: scene.value!.id, layer: layer.value!.id, changes, index })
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
/** Moves the layer against one side, or the centre, of the canvas. */
function align(axis: 'x' | 'y', at: number) {
  const length = axis === 'x' ? 'width' : 'height'
  updateLayer({ [axis]: Math.round((document.value[length] - (layer.value![length] ?? document.value[length])) * at) })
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
function setStop(name: string, index: number, changes: Partial<Record<keyof MotionStop, unknown>>) {
  const stops = [...motion.value!.properties[name]!]
  const stop = Object.fromEntries(Object.entries({ ...stopOf(stops[index]!), ...changes }).filter(([, value]) => value !== null)) as unknown as MotionStop
  stops[index] = Object.keys(stop).length === 1 ? stop.value : stop
  setStops(name, stops)
}
</script>

<template>
  <section v-if="layer && scene && view === 'motion' && motion" ref="motionPanel" class="panel inspector" :aria-label="t('Movimiento')">
    <header>
      <button class="icon" :aria-label="t('Volver a los movimientos')" :title="t('Volver')" @click="run('select', { scene: scene.id, layer: layer.id })"><ArrowLeft /></button>
      <h2>{{ layer.name ?? layer.id }}</h2>
      <button class="icon" :aria-label="t('Eliminar movimiento')" :title="t('Eliminar movimiento')" @click="run('remove_motion', { ...place(), index: selection.motion })"><Trash2 /></button>
    </header>
    <details open>
      <summary><h3>{{ t('Destino') }}</h3><ChevronDown /></summary>
      <div class="frame-controls">
        <span>{{ t('Controles') }}</span>
        <button class="icon" :aria-label="t('Primer fotograma')" :title="t('Primer fotograma')" @click="selectFrame(0)"><ChevronsLeft /></button>
        <button class="icon" :aria-label="t('Fotograma anterior')" :title="t('Fotograma anterior')" :disabled="!selectedIndex(last + 1)" @click="selectFrame(selectedIndex(last + 1) - 1)"><ChevronLeft /></button>
        <button class="icon" :aria-label="t('Fotograma siguiente')" :title="t('Fotograma siguiente')" :disabled="selectedIndex(last + 1) === last" @click="selectFrame(selectedIndex(last + 1) + 1)"><ChevronRight /></button>
        <button class="icon" :aria-label="t('Último fotograma')" :title="t('Último fotograma')" @click="selectFrame(last)"><ChevronsRight /></button>
        <button class="icon" :aria-label="t('Ver todos los fotogramas')" :title="t('Ver todos los fotogramas')" :aria-pressed="expanded" @click="expanded = !expanded"><ListTree /></button>
      </div>
      <Field :label="t('Elemento')" type="select" :value="motion.target ?? 'root'" :options="[...new Set([...targets, motion.target ?? 'root'])].map(name => [name, translated(names[name], name)])" @change="updateMotion({ target: $event })" />
      <div v-for="(stops, name) in motion.properties" :key="name" class="keys">
        <header v-if="expanded"><b>{{ translated(shownProperties[name], String(name)) }}</b><code v-if="shownProperties[name]">{{ name }}</code><button class="icon" :aria-label="t('Añadir valor a {name}', { name: String(name) })" :title="t('Añadir valor')" @click="setStops(String(name), [...stops, stopOf(stops.at(-1)!).value])"><Plus /></button><button class="icon" :aria-label="t('Eliminar {name}', { name: String(name) })" :title="t('Eliminar propiedad')" @click="setStops(String(name), null)"><Trash2 /></button></header>
        <div v-for="(stop, i) in stops" v-show="expanded || i === selectedIndex(stops.length)" :key="i" class="stop" :class="{ current: keyframe?.property === name && keyframe.index === i }">
          <button class="frame-jump" :title="t('Seleccionar {property} {index}', { property: String(name), index: i + 1 })" @click="selectFrame(i, String(name))">
            <span>{{ name }}</span><small>{{ i + 1 }}/{{ stops.length }}</small><Diamond />
          </button>
          <input :aria-label="t('Posición de {name} {index}', { name: String(name), index: i + 1 })" type="number" min="0" max="1" step="0.05" :placeholder="(i / Math.max(1, stops.length - 1)).toFixed(2)" :value="stopOf(stop).offset" @change="setStop(String(name), i, { offset: ($event.target as HTMLInputElement).value === '' ? null : Number(($event.target as HTMLInputElement).value) })">
          <input :aria-label="`${name} ${i + 1}`" :value="stopOf(stop).value" @change="setStop(String(name), i, { value: fromText(($event.target as HTMLInputElement).value) })">
          <button v-if="expanded" class="icon" :disabled="stops.length < 3" :aria-label="t('Quitar {name} {index}', { name: String(name), index: i + 1 })" :title="t('Quitar')" @click="setStops(String(name), stops.filter((_, n) => n !== i))"><X /></button>
        </div>
      </div>
      <form class="adder" @submit.prevent="setStops(propertyName, [0, 1]); propertyName = ''">
        <input v-model="propertyName" required :aria-label="t('Propiedad nueva')" list="properties" :placeholder="t('Añadir propiedad')">
        <datalist id="properties"><option v-for="name in ['x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'opacity', 'blur', 'draw', 'radial', 'color', 'background-color', 'border-radius', 'letter-spacing', 'font-stretch', 'clipPath']" :key="name" :value="name" /></datalist>
        <button class="icon" :aria-label="t('Añadir propiedad')" :title="t('Añadir propiedad')"><Plus /></button>
      </form>
    </details>
    <details open>
      <summary><h3>{{ t('Parámetros') }}</h3><ChevronDown /></summary>
      <Field :label="t('Momento')" type="select" :value="String(motion.at ?? 'start')" :options="[['start', t('Entrada')], ['end', t('Salida')], ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => [String(n), t('Paso {step}', { step: n })] as [string, string])]" @change="updateMotion({ at: Number($event) || $event })" />
      <Field :label="t('Retraso')" unit="ms" type="number" :min="0" :step="50" :value="motion.delay" placeholder="0" @change="updateMotion({ delay: $event })" />
      <Field :label="t('Duración')" unit="ms" type="number" :min="0" :step="50" :value="motion.duration" @change="updateMotion({ duration: $event })" />
      <details class="easing">
        <summary :title="t('Editar curva')"><span>{{ t('Curva') }}</span><Curve :ease="motion.ease" /><ChevronDown /></summary>
        <Field :label="t('Curva')" :list="curves" :value="motion.ease" placeholder="linear" @change="updateMotion({ ease: $event })" />
        <Curve :ease="motion.ease" />
        <div class="chips"><button v-for="curve in ['outExpo', 'inOutQuart', 'outBack', 'spring(0.5)', 'linear']" :key="curve" :aria-pressed="(motion.ease ?? 'linear') === curve" :title="curve" :aria-label="t('Curva {curve}', { curve })" @click="updateMotion({ ease: curve })"><Curve :ease="curve" /></button></div>
      </details>
      <Field :label="t('Escalonado')" unit="ms" type="number" :min="0" :step="50" :value="motion.spread" placeholder="0" @change="updateMotion({ spread: $event })" />
      <Field :label="t('Empezar por')" type="select" :value="motion.spreadFrom ?? 'first'" :options="[['first', t('El primero')], ['last', t('El último')], ['center', t('El centro')]]" @change="updateMotion({ spreadFrom: $event })" />
      <Field :label="t('Repetir')" :value="motion.repeat" placeholder="1" :list="['infinite', '2', '3']" @change="updateMotion({ repeat: Number($event) || $event })" />
      <Field :label="t('Ida y vuelta')" type="checkbox" :value="motion.alternate" @change="updateMotion({ alternate: $event })" />
    </details>
  </section>

  <section v-else-if="layer && scene && view === 'motion'" class="panel inspector" :aria-label="t('Movimientos')">
    <h3 v-if="layer.motions?.length">{{ t('Movimientos de la capa') }}</h3>
    <div class="motions">
      <button v-for="(item, i) in layer.motions" :key="i" :class="{ exit: item.at === 'end', step: typeof item.at === 'number' }" @click="run('select', { ...place(), motion: i })">
        <Curve :ease="item.ease" /><span><b>{{ translated(names[item.target ?? 'root'], item.target ?? 'root') }}</b>{{ summaryOf(item.properties) }}</span><small>{{ item.at === 'end' ? t('Salida') : typeof item.at === 'number' ? t('Paso {step}', { step: item.at }) : `${item.delay ?? 0} ms` }}</small>
      </button>
    </div>
    <h3>{{ t('Añadir un efecto') }}</h3>
    <Field v-if="targets.length > 1" :label="t('Elemento')" type="select" :value="target" :options="targets.map(name => [name, translated(names[name], name)])" @change="target = $event" />
    <Effects @add="addPreset" />
  </section>

  <section v-else-if="layer && scene" class="panel inspector" :aria-label="t('Capa')">
    <header>
      <i class="label" :style="{ '--label': labelOf(scene, layer.id) }" />
      <input class="title" :aria-label="t('Nombre de la capa')" :value="layer.name ?? layer.id" @change="updateLayer({ name: ($event.target as HTMLInputElement).value || null })">
      <button class="icon" :aria-label="t('Duplicar capa')" :title="t('Duplicar (Ctrl D)')" @click="run('duplicate_layer', place())"><Copy /></button>
      <button class="icon" :aria-label="t('Eliminar capa')" :title="t('Eliminar (Supr)')" @click="run('remove_layer', place())"><Trash2 /></button>
    </header>
    <details :open="!!Object.keys(layer.props ?? {}).length">
      <summary><h3>{{ t('Contenido') }}</h3><ChevronDown /></summary>
      <p v-if="!Object.keys(layer.props ?? {}).length" class="hint">{{ t('El componente no recibe propiedades.') }}</p>
      <div v-for="(value, name) in layer.props" :key="name" class="prop" :class="{ linked: binding(value), compact: !binding(value) && (isColor(String(name), value) || isNumber(value)) }">
        <Field v-if="binding(value)" :label="t('{name}: dato de la señal', { name: nameOf(name) })" :value="binding(value)!.$from" @change="$event && updateLayer({ props: { [name]: { ...binding(value), $from: $event } } })" />
        <Field v-if="binding(value)" :label="t('Si falta')" :value="toText(binding(value)!.default)" @change="updateLayer({ props: { [name]: { $from: binding(value)!.$from, default: fromText($event ?? '') } } })" />
        <Field v-else :label="nameOf(name)" :type="isColor(String(name), value) ? 'color' : isNumber(value) ? 'number' : typeof value === 'object' && value ? 'area' : 'text'" :value="toText(value)" @change="updateLayer({ props: { [name]: typeof value === 'string' ? String($event ?? '') : typeof value === 'number' ? ($event ?? 0) : fromText(String($event ?? '')) } })" />
        <span class="tools">
          <button class="icon" :aria-pressed="!!binding(value)" :aria-label="t(binding(value) ? 'Usar un valor fijo en {name}' : 'Enlazar {name}', { name: String(name) })" :title="binding(value) ? t('Usar un valor fijo') : t('Leer el dato de la señal')" @click="linkProp(String(name), value, !binding(value))"><Unlink v-if="binding(value)" /><Link v-else /></button>
          <button class="icon" :aria-label="t('Eliminar la propiedad {name}', { name: String(name) })" :title="t('Eliminar propiedad')" @click="updateLayer({ props: { [name]: null } })"><X /></button>
        </span>
      </div>
      <form class="adder" @submit.prevent="updateLayer({ props: { [propName]: '' } }); propName = ''"><input v-model="propName" required :aria-label="t('Nombre de la propiedad')" :placeholder="t('Otra propiedad')"><button class="icon" :aria-label="t('Añadir propiedad')" :title="t('Añadir propiedad')"><Plus /></button></form>
    </details>
    <details open>
      <summary><h3>{{ t('Posición') }}</h3><ChevronDown /></summary>
      <div class="buttons alignment"><button v-for="[axis, at, title, icon] in alignButtons" :key="title" class="icon" :aria-label="t(title)" :title="t(title)" @click="align(axis, at)"><component :is="icon" /></button><i class="gap" />
        <button class="icon" :aria-label="t('Traer adelante')" :title="t('Traer adelante')" :disabled="scene.layers.at(-1) === layer" @click="updateLayer({}, scene.layers.indexOf(layer) + 1)"><BringToFront /></button>
        <button class="icon" :aria-label="t('Enviar atrás')" :title="t('Enviar atrás')" :disabled="scene.layers[0] === layer" @click="updateLayer({}, scene.layers.indexOf(layer) - 1)"><SendToBack /></button>
      </div>
      <div class="grid bounds">
        <Field label="X" type="number" :value="layer.x" placeholder="0" @input="preview({ x: $event })" @change="updateLayer({ x: $event })" />
        <Field label="Y" type="number" :value="layer.y" placeholder="0" @input="preview({ y: $event })" @change="updateLayer({ y: $event })" />
        <Field :label="t('Ancho')" type="number" :min="0" :value="layer.width" :placeholder="document.width" @input="preview({ width: $event })" @change="updateLayer({ width: $event })" />
        <Field :label="t('Alto')" type="number" :min="0" :value="layer.height" :placeholder="document.height" @input="preview({ height: $event })" @change="updateLayer({ height: $event })" />
      </div>
      <Field :label="t('Escala')" type="slider" :min="0" :max="3" :step="0.01" :value="layer.scale" placeholder="1" @input="preview({ scale: $event })" @change="updateLayer({ scale: $event })" />
      <Field :label="t('Rotación')" type="slider" :min="-180" :max="180" :step="1" :value="layer.rotate" placeholder="0" @input="preview({ rotate: $event })" @change="updateLayer({ rotate: $event })" />
      <Field :label="t('Opacidad')" type="slider" :min="0" :max="1" :step="0.01" :value="layer.opacity" placeholder="1" @input="preview({ opacity: $event })" @change="updateLayer({ opacity: $event })" />
    </details>
    <details>
      <summary><h3>{{ t('Tiempo y componente') }}</h3><ChevronDown /></summary>
      <div class="grid">
        <Field :label="t('Aparece')" unit="ms" type="number" :min="0" :step="100" :value="layer.start" placeholder="0" @change="updateLayer({ start: $event })" />
        <Field :label="t('Desaparece')" unit="ms" type="number" :min="0" :step="100" :value="layer.end" :placeholder="t('Al cerrar')" @change="updateLayer({ end: $event })" />
        <Field :label="t('Contenido horizontal')" type="select" :value="layer.justify" :options="alignments" @change="updateLayer({ justify: $event })" />
        <Field :label="t('Contenido vertical')" type="select" :value="layer.align" :options="alignments" @change="updateLayer({ align: $event })" />
        <Field :label="t('Componente')" type="select" :value="layer.component" :options="Object.keys(document.components)" @change="updateLayer({ component: $event })" />
        <Field label="Id" :value="layer.id" @change="$event && updateLayer({ id: $event })" />
      </div>
    </details>
  </section>

  <section v-else-if="view === 'motion'" class="panel inspector"><p class="hint">{{ t('Selecciona una capa para animarla.') }}</p></section>

  <section v-else-if="scene" class="panel inspector" :aria-label="t('Escena')">
    <header>
      <input class="title" :aria-label="t('Nombre de la escena')" :value="scene.name ?? scene.id" @change="updateScene({ name: ($event.target as HTMLInputElement).value || null })">
      <button class="icon" :aria-label="t('Duplicar escena')" :title="t('Duplicar')" @click="run('duplicate_scene', { scene: scene.id })"><Copy /></button>
      <button class="icon" :aria-label="t('Eliminar escena')" :title="t('Eliminar')" @click="run('remove_scene', { scene: scene.id })"><Trash2 /></button>
    </header>
    <details open>
      <summary><h3>{{ t('Parámetros') }}</h3><ChevronDown /></summary>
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
    </details>
    <div class="scene-actions">
      <button @click="run('show_scene', { scene: scene.id })"><Eye />{{ t('Abrir') }}</button>
      <button @click="run('hide_scene', { scene: scene.id })"><EyeOff />{{ t('Cerrar') }}</button>
    </div>
    <button class="document-settings" @click="run('select')"><Settings2 />{{ t('Ajustes del documento') }}</button>
  </section>

  <section v-else class="panel inspector" :aria-label="t('Documento')">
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

<style src="./inspector.css"></style>
<style scoped>
.stop.current { outline: 1px solid var(--accent); outline-offset: 3px; border-radius: 4px; scroll-margin: 10px }
</style>

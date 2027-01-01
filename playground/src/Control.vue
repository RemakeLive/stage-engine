<script setup lang="ts">
import { t, localizeDiagnostic } from './i18n.ts'
import { interpolate, translatePair, type LocalePairs } from './locale.ts'
import { additionalEnglishDescriptions, controlLocales } from './i18n-control-locales.ts'
import { Check, Copy, Play } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { commands } from './commands.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio; connected: boolean }>()
const { log } = studio
const name = ref('get_document')
const args = ref('{}')
const result = ref('')
const list = ref<HTMLElement>()
const endpoint = `${location.origin}/control`
const local = Object.entries(commands).filter(([, command]) => !command.remote).map(([name]) => name)
const command = computed(() => commands[name.value]!)
const descriptions: Record<string, string> = {
  ...additionalEnglishDescriptions,
  get_document: 'Returns the open document. Component sources are omitted unless you request sources.',
  get_component: 'Returns the component’s Vue source and declared controls.',
  get_state: 'Returns playback state, selection and layer errors.',
  get_controls: 'Returns declared controls, layer values and signal links.',
  set_control_default: 'Updates the shared default without changing source or layer overrides.',
  set_control: 'Sets a control or its linked fallback. Use null to restore the default without unlinking.',
  new_document: 'Starts an empty document with the main scene.',
  set_document: 'Replaces the entire document with a version 1 StageDocument.',
  update_document: 'Changes the canvas or shared styles. null removes a field.',
  set_sequence: 'Defines slide or chapter order. An empty list removes the sequence.',
  set_component: 'Creates or replaces a Vue SFC with Tailwind classes, scoped styles, defineProps, useLayer, useStage and onFrame. Use data-motion to mark animated elements.',
  remove_component: 'Removes a component that no layer uses.',
  rename_component: 'Renames a component and updates its layers.',
  add_scene: 'Adds a scene.',
  update_scene: 'Changes scene fields. null removes a field. A new ID is also updated in the sequence.',
  remove_scene: 'Removes a scene from the document and sequence.',
  duplicate_scene: 'Copies a scene and its layers immediately after it.',
  duplicate_layer: 'Copies a layer slightly offset and in front.',
  add_layer: 'Adds a layer to a scene. Later layers appear in front.',
  update_layer: 'Changes layer fields. null removes a field. Props are merged.',
  save_variant: 'Save typed control values as a new variant, apply it and preserve signal bindings.',
  remove_variant: 'Remove a variant with no fixed references. Dynamic links will use their fallback.',
  group_layers: 'Group layers in the given order without changing their depth or timing.',
  update_group: 'Edit a group or stack. Use local for this canvas size only and reset to remove that override.',
  ungroup_layers: 'Detach layers with their current placement and format overrides.',
  nudge_layer: 'Moves a layer from its current position in canvas pixels.',
  remove_layer: 'Removes a layer.',
  add_motion: 'Adds a custom motion or preset effect to a layer. Available effects are listed in the editor.',
  update_motion: 'Changes motion fields. null removes a field. Available easing curves are listed in the editor.',
  remove_motion: 'Removes a motion.',
  undo: 'Undoes the last document change.',
  redo: 'Redoes the last undone change.',
  select: 'Selects a scene, layer or motion in the editor. Omit scene to select the document.',
  play: 'Starts or resumes playback.',
  pause: 'Pauses everything, including CSS animations.',
  seek: 'Seeks to a time on the timeline or within the specified scene.',
  preview_scene: 'Shows a paused scene with its entries completed for editing or capture. Closes other signal-triggered scenes.',
  set_volume: 'Sets master volume from 0 to 1. Audio still requires a user gesture.',
  set_rate: 'Changes playback speed. 1 is normal speed.',
  next: 'Advances one step or to the next scene.',
  previous: 'Goes back one step or scene.',
  go_to: 'Moves to a scene in the sequence.',
  show_scene: 'Opens a scene with its data without waiting for a signal.',
  hide_scene: 'Closes an open scene, or all scenes outside the sequence if scene is omitted.',
  send_signal: 'Sends a named signal. Opens any scenes waiting for it.',
  export_html: 'Downloads an offline HTML file in the browser.',
  capture: 'Returns a canvas image of the current time or a specified scene and time, without changing the visible demo.',
  list_catalog: 'Lists the published projects and reusable blocks with their identifiers.',
  load_example: 'Opens a project by ID from list_catalog.',
  add_block: 'Adds a designed, animated block and its component and typography. Signal-triggered blocks create their own scene unless scene is specified.',
}
const localizedDescriptions: LocalePairs = controlLocales
const description = computed(() => translatePair(
  command.value.description,
  descriptions[name.value] ?? command.value.description,
  localizedDescriptions[name.value],
))

watch(name, () => {
  const { properties = {}, required = [] } = command.value.input
  const blank: Record<string, unknown> = { object: {}, array: [], number: 0, integer: 0, boolean: false }
  args.value = JSON.stringify(Object.fromEntries(required.map(key => [key, properties[key]!.enum?.[0] ?? blank[properties[key]!.type as string] ?? ''])), null, 2)
})
watch(() => log.value.length + (log.value.at(-1)?.id ?? 0), async () => {
  await nextTick()
  if (list.value) list.value.scrollTop = list.value.scrollHeight
}, { immediate: true })

async function run() {
  try {
    result.value = JSON.stringify(await studio.execute(name.value, JSON.parse(args.value || '{}'), 'user'), null, 2) ?? ''
  } catch (failure) {
    result.value = interpolate(translatePair('Error: {message}', 'Error: {message}', controlLocales['Error: {message}']), {
      message: localizeDiagnostic((failure as Error).message),
    })
  }
}
const copied = ref(false)
async function copy() {
  await navigator.clipboard.writeText(endpoint).catch(() => {})
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}
const brief = (value: object) => {
  const text = JSON.stringify(value)
  return text.length > 220 ? `${text.slice(0, 220)}…` : text
}
</script>

<template>
  <section class="panel control" :aria-label="t('Control')">
    <p class="connection"><i class="live" :class="{ on: connected }" /><output>{{ connected ? t('Control externo activo') : t('Sin control externo') }}</output></p>
    <label v-if="connected" class="field"><span>{{ t('Dirección JSON') }}</span><span class="box"><input readonly :value="endpoint" @focus="($event.target as HTMLInputElement).select()"><button class="icon" :aria-label="t('Copiar la dirección')" :title="t('Copiar')" @click="copy"><Check v-if="copied" /><Copy v-else /></button></span></label>
    <p v-else class="hint">{{ t('Otro código de esta página puede llamar a') }} <code>stageControl.execute(command, args)</code>.</p>
    <h3>{{ t('Actividad') }}</h3>
    <ol ref="list" class="log">
      <li v-for="entry in log" :key="entry.id" :class="{ error: entry.error, program: entry.source === 'program' }">
        <b>{{ entry.name }}</b><small>{{ entry.source === 'program' ? t('Programa') : t('Tú') }}</small>
        <code v-if="Object.keys(entry.args).length">{{ brief(entry.args) }}</code>
        <span v-if="entry.error">{{ localizeDiagnostic(entry.error) }}</span>
      </li>
    </ol>
    <details>
      <summary><h3>{{ t('Probar un comando') }}</h3></summary>
      <select v-model="name" :aria-label="t('Comando')"><option v-for="item in local" :key="item">{{ item }}</option></select>
      <p class="hint">{{ description }}</p>
      <textarea v-model="args" :aria-label="t('Argumentos')" rows="4" spellcheck="false" @keydown.ctrl.enter.prevent="run" />
      <button @click="run"><Play />{{ t('Ejecutar') }}</button>
      <pre v-if="result" :aria-label="t('Resultado')">{{ result }}</pre>
    </details>
  </section>
</template>

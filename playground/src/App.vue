<script setup lang="ts">
import { t, locale, setLocale, type Locale, type Message } from './i18n.ts'
import { ChevronDown, Clock3, Download, FilePlus2, FolderOpen, Keyboard, Layers, LibraryBig, Moon, AudioLines, Volume2, VolumeX, Redo2, Save, SlidersHorizontal, Sun, Undo2, X, Zap, Eye } from '@lucide/vue'
import { ChevronUp, Check, Pencil, ArrowUpRight, ChevronLeft, ChevronRight, RotateCw, AlignLeft, PanelsTopLeft } from '@lucide/vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { StageDocument } from '../../src/index.ts'
import { bindKeyboard, type StagePlayer } from '../../src/player/index.ts'
import Control from './Control.vue'
import { connectControl } from './control.ts'
import Canvas from './Canvas.vue'
import Code from './Code.vue'
import { examples } from './examples.ts'
import Inspector from './Inspector.vue'
import Library from './Library.vue'
import LoadingStatus from './LoadingStatus.vue'
import Outline from './Outline.vue'
import PanelDividers from './PanelDividers.vue'
import Signals from './Signals.vue'
import { createStudio } from './studio.ts'
import Transport from './Transport.vue'
import Mixer from './audio/Mixer.vue'
import Timeline from './Timeline.vue'

import { bindProject, embedded, showExamples } from './embed.ts'

const MotionWorkspace = defineAsyncComponent(() => import('./MotionWorkspace.vue'))
const desktop = matchMedia('(min-width: 901px)')
const large = ref(desktop.matches)
const motionMode = ref(location.hash === '#engine')
const motion = computed(() => motionMode.value && large.value && !wide.value)
const motionSide = ref(true)
const guides = ref(false)
const snap = ref(true)
const host = location.host
function media() { large.value = desktop.matches }
function standard(view?: 'design' | 'code') {
  if (view) tab.value = view
  motionMode.value = false
}
const storage = 'stage-engine:document'
const studio = createStudio(embedded)
const { document, bundle, state, past, future, busy, failures, error, selection, run } = studio
const tab = ref<'design' | 'motion' | 'code' | 'control'>('design')
const left = ref<'layers' | 'library'>('layers')
const bottom = ref<'time' | 'signals' | 'audio'>('time')
const collapsed = ref(false)
const wide = ref(false)
const mobile = ref<'left' | 'main' | 'side'>('main')
const file = ref('')
const hasDrafts = ref(false)
const connected = ref(false)
const menu = ref(false)
const help = ref<HTMLDialogElement>()
const projectButton = ref<HTMLButtonElement>()
const currentExample = ref('')
function closeProject() {
  if (!menu.value) return
  menu.value = false
  projectButton.value?.focus()
}
function onProjectBlur(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !(event.currentTarget as HTMLElement).contains(event.relatedTarget)) menu.value = false
}
function navigateTabs(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const current = (event.target as HTMLElement).closest<HTMLButtonElement>('[role=tab]')
  if (!current) return
  event.preventDefault()
  event.stopPropagation()
  const items = [...current.parentElement!.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const next = items.indexOf(current) + (event.key === 'ArrowRight' ? 1 : -1)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (next + items.length) % items.length
  items[index]!.focus()
  items[index]!.click()
}
const saved = ref(false)
const notice = ref<Message | ''>('')
function storedValue(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
const light = ref(storedValue('stage-engine:theme') === 'light')
const upload = ref<HTMLInputElement>()
const readingFile = ref(false)
const loadingProject = computed(() => studio.loading.value || readingFile.value)
const exampleCategories = { engine: 'Animación', kinetic: 'Animación', impact: 'Física 3D', music: 'Audiovisual', animation: 'Animación', overlay: 'Overlay', presentation: 'Presentación', webgl: 'Escena 3D', yoru: 'Escena 3D', nadir: 'Overlay' } as const satisfies Record<keyof typeof examples, Message>
const tabs = [['design', 'Diseño'], ['motion', 'Movimiento'], ['code', 'Código'], ['control', 'Control']] as const
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const inSequence = computed(() => !!document.value.sequence?.scenes.includes(selection.scene))
const playing = computed(() => !!state.value?.playing && !state.value.ended)
let ready = false
let timer: ReturnType<typeof setTimeout> | undefined
let noticeTimer: ReturnType<typeof setTimeout>
let unbind = () => {}
let disconnect = () => {}

function say(text: Message) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 2600)
}
// Keep the source in sync even before the Code tab mounts.
watch(() => scene.value?.layers.find(row => row.id === selection.layer)?.component, component => {
  if (component) file.value = component
})
function pickFile(name: string) {
  file.value = name
  const rows = scene.value?.layers.filter(row => row.component === name) ?? []
  if (rows.some(row => row.id === selection.layer)) return
  // A shared component has no unique owner. Never guess which instance to edit.
  if (rows.length === 1) run('select', { scene: selection.scene, layer: rows[0]!.id })
  else if (selection.layer) run('select', { scene: selection.scene })
}
function openCode(name: string) {
  pickFile(name)
  tab.value = 'code'
  mobile.value = 'side'
}
function openLibrary() {
  standard()
  wide.value = false
  left.value = 'library'
  mobile.value = 'left'
}
async function selectActiveMotion() {
  const id = state.value?.scene ?? selection.scene
  const row = document.value.scenes.find(item => item.id === id)
  if (!row) return
  const layer = row.layers.find(item => item.motions?.length)
  await run('select', { scene: id, ...(layer && { layer: layer.id, motion: 0 }) })
}
async function example(name: string) {
  closeProject()
  if (!await run('load_example', { name })) return
  motionMode.value = name === 'engine'
  if (motionMode.value) {
    await run('pause')
    await run('select', { scene: 'engine', layer: 'camera', motion: 0 })
    await run('seek', { scene: 'engine', time: 4717 })
    guides.value = false
    motionSide.value = true
    collapsed.value = false
  }
  if (name === 'kinetic') {
    await run('select', { scene: 'assembly', layer: 'drive', motion: 0 })
    tab.value = 'motion'
  }
  currentExample.value = name
  if (!embedded) history.replaceState(null, '', `#${name}`)
  bottom.value = (name === 'webgl' || name === 'impact' || name === 'music') ? 'audio' : 'time'
  mobile.value = 'main'
}
async function create() {
  closeProject()
  if (await run('new_document')) openLibrary()
}
async function save() {
  closeProject()
  const project = await studio.currentDocument()
  const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }))
  Object.assign(globalThis.document.createElement('a'), { href: url, download: 'stage.json' }).click()
  URL.revokeObjectURL(url)
}
async function openFile(event: Event) {
  const input = event.target as HTMLInputElement
  const source = input.files?.[0]
  if (!source) return
  closeProject()
  mobile.value = 'main'
  readingFile.value = true
  try {
    if (await run('set_document', { document: JSON.parse(await source.text()) as StageDocument }) && motionMode.value) await selectActiveMotion()
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    readingFile.value = false
    input.value = ''
  }
}
async function exportHtml() {
  if (await run('export_html')) say('Se solicitó la descarga del HTML.')
}
function flushSave() { if (timer !== undefined) store() }
function store() {
  clearTimeout(timer)
  timer = undefined
  if (embedded) return
  try {
    localStorage.setItem(storage, JSON.stringify(document.value))
    localStorage.setItem('stage-engine:workspace', motionMode.value ? 'motion' : 'standard')
    saved.value = true
  } catch {
    saved.value = false
    say('No se pudo guardar. Usa Proyecto → Guardar como JSON.')
  }
}
// The undo history tells an edit from an example that has just been opened.
watch(document, () => {
  if (!ready) return
  saved.value = false
  clearTimeout(timer)
  timer = setTimeout(store, 600)
})
watch(light, value => {
  globalThis.document.documentElement.dataset.theme = value ? 'light' : 'dark'
  try { localStorage.setItem('stage-engine:theme', value ? 'light' : 'dark') } catch { /* Session only. */ }
}, { immediate: true })
watch(studio.keyframe, value => { if (value) tab.value = 'motion' })
watch(() => selection.motion, motion => { if (motion !== null && tab.value === 'design') tab.value = 'motion' })

/** Scene played on its own from the editor. It goes back to its editing view when it ends. */
const rehearsing = ref('')
watch(state, value => {
  if (!rehearsing.value || value?.active.some(item => item.scene === rehearsing.value)) return
  const id = rehearsing.value
  rehearsing.value = ''
  if (selection.scene === id && !value?.queued) run('preview_scene', { scene: id })
})
// The panels follow the chapter on screen until a layer is chosen.
watch(() => playing.value && state.value?.index !== -1 && state.value?.scene, id => { if (id && !selection.layer) studio.follow(id) })
async function toggle() {
  if (playing.value) {
    rehearsing.value = ''
    return run('pause')
  }
  const own = scene.value && !inSequence.value && scene.value.duration
  const open = state.value?.active.some(item => item.scene === selection.scene)
  if (own && !open) await run('seek', { scene: selection.scene, time: 0 })
  await run('play')
  if (own) rehearsing.value = selection.scene
}
async function restart() {
  if (inSequence.value && state.value?.duration) await run('seek', { time: 0 })
  else if (inSequence.value) await run('go_to', { scene: document.value.sequence!.scenes[0] })
  else if (scene.value) await run('seek', { scene: scene.value.id, time: 0 })
  await run('play')
  if (scene.value?.duration && !inSequence.value) rehearsing.value = scene.value.id
}
const audioLabel = computed(() => !studio.audioEnabled.value ? t('Activar audio') : studio.volume.value ? t('Silenciar mezcla') : t('Restaurar volumen'))
let previousVolume = 1
function sound() {
  if (!studio.audioEnabled.value) return studio.enableAudio()
  if (studio.volume.value) previousVolume = studio.volume.value
  return run('set_volume', { volume: studio.volume.value ? 0 : previousVolume })
}
function shortcut(event: KeyboardEvent) {
  const key = event.key.toLowerCase()
  if (help.value?.open) return
  if (key === 'escape') {
    closeProject()
    if (!wide.value && motion.value) standard()
    wide.value = false
    return
  }
  if (menu.value) return
  // Never apply shortcuts from the previous project's selection to its replacement.
  if (loadingProject.value) {
    if ((event.ctrlKey || event.metaKey) && key === 's') event.preventDefault()
    event.stopImmediatePropagation()
    return
  }
  const command = event.ctrlKey || event.metaKey
  if (command && key === 's') {
    event.preventDefault()
    if (embedded) {
      // Ctrl/Cmd+S does not commit a focused input like clicking the menu does.
      if (event.target instanceof HTMLInputElement || (event.target instanceof HTMLTextAreaElement && event.target.closest('.field'))) {
        event.target.blur()
        event.target.focus({ preventScroll: true })
      }
      save()
      return
    }
    store()
    if (hasDrafts.value) say('Hay cambios de código sin aplicar')
    else if (saved.value) say('Guardado en este navegador')
    return
  }
  if ((event.target as HTMLElement).closest('input, textarea, select')) return
  const place = selection.layer && { scene: selection.scene, layer: selection.layer }
  if (command && (key === 'z' || key === 'y')) {
    event.preventDefault()
    run(event.shiftKey || key === 'y' ? 'redo' : 'undo')
  } else if (command && key === 'd' && place) {
    event.preventDefault()
    run('duplicate_layer', place)
  } else if ((key === 'delete' || key === 'backspace') && place) {
    run('remove_layer', place)
  } else if (place && key.startsWith('arrow') && !(event.target as HTMLElement).closest('button')) {
    event.preventDefault()
    event.stopImmediatePropagation()
    const layer = scene.value!.layers.find(row => row.id === place.layer)!
    const axis = key === 'arrowleft' || key === 'arrowright' ? 'x' : 'y'
    const step = (key === 'arrowleft' || key === 'arrowup' ? -1 : 1) * (event.shiftKey ? 10 : 1)
    run('update_layer', { ...place, changes: { [axis]: (layer[axis] ?? 0) + step } })
  } else if (key === ' ' && (motion.value || !document.value.sequence) && !(event.target as HTMLElement).closest('button')) {
    event.preventDefault()
    event.stopImmediatePropagation()
    toggle()
  }
}
const closeMenu = (event: Event) => { if (!(event.target as Element).closest('.project')) menu.value = false }

onMounted(async () => {
  const name = location.hash.slice(1)
  desktop.addEventListener('change', media)
  addEventListener('pagehide', flushSave)
  addEventListener('keydown', shortcut)
  addEventListener('pointerdown', closeMenu)
  unbind = bindKeyboard({ next: () => run('next'), previous: () => run('previous'), goTo: () => run('go_to', { scene: document.value.sequence?.scenes[0] }) } as unknown as StagePlayer)
  if (embedded) {
    disconnect = bindProject(studio)
    return
  }
  let stored: StageDocument | undefined
  try { stored = JSON.parse(storedValue(storage) ?? 'null') } catch { say('No se pudo leer el proyecto guardado.') }
  if (Object.hasOwn(examples, name)) await example(name)
  else if (stored && await run('set_document', { document: stored })) {
    saved.value = true
    motionMode.value = storedValue('stage-engine:workspace') === 'motion'
    if (motionMode.value) await selectActiveMotion()
  }
  else await example('animation')
  ready = true
  // An edited example is no longer the example: reloading must open the edited one.
  watch(past, () => {
    currentExample.value = ''
    if (location.hash) history.replaceState(null, '', location.pathname)
  })
  disconnect = connectControl(studio, value => { connected.value = value })
})
onBeforeUnmount(() => {
  flushSave()
  clearTimeout(noticeTimer)
  desktop.removeEventListener('change', media)
  removeEventListener('pagehide', flushSave)
  removeEventListener('keydown', shortcut)
  removeEventListener('pointerdown', closeMenu)
  unbind()
  disconnect()
  studio.dispose()
})
</script>
<style src="./workspace.css"></style>

<template>
  <div class="app" :class="[`show-${wide ? 'main' : mobile}`, { wide, collapsed, 'motion-view': motion, 'no-side': motion && !motionSide, starting: loadingProject && !bundle }]" @keydown="navigateTabs">
    <header class="top">
      <div v-if="motion" class="window-buttons">
        <button title="Standard workspace" @click="standard()" />
        <button title="Toggle timeline" @click="collapsed = !collapsed" />
        <button title="Toggle inspector" @click="motionSide = !motionSide" />
        <button :aria-label="t('Deshacer')" :disabled="!past.length" @click="run('undo')"><ChevronLeft /></button>
        <button :aria-label="t('Rehacer')" :disabled="!future.length" @click="run('redo')"><ChevronRight /></button>
      </div>
      <h1 v-else><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 8h20v5H2zM6 14.5h24v5H6zM2 21h14v5H2z" /></svg><span>Stage Engine</span></h1>
      <div class="project" @focusout="onProjectBlur">
        <button ref="projectButton" :aria-expanded="menu" aria-controls="project-menu" :aria-label="t('Proyecto')" @click="menu = !menu"><template v-if="motion"><AlignLeft /><span>{{ host || document.name }}</span></template><template v-else><FolderOpen /><span>{{ t('Proyecto') }}</span><ChevronDown /></template></button>
        <button v-if="motion" class="replay" title="Restart scene" @click="run('seek', { scene: selection.scene, time: 0 })"><RotateCw /></button>
        <div v-if="menu" id="project-menu" class="menu">
          <div class="file-actions">
            <button @click="create"><FilePlus2 />{{ t('Documento nuevo') }}</button>
            <button @click="upload!.click()"><FolderOpen />{{ t('Abrir un archivo JSON') }}</button>
            <button @click="save"><Save />{{ t('Guardar como JSON') }}</button>
            <button @click="closeProject(); help?.showModal()"><Keyboard />{{ t('Atajos de teclado') }}</button>
          </div>
          <template v-if="showExamples">
            <h2>{{ t('Ejemplos') }}</h2>
            <nav :aria-label="t('Ejemplos')" class="examples">
              <button v-for="(item, id) in examples" :key="id" :aria-current="id === currentExample" @click="example(String(id))">
                <img :src="`./thumbnails/example-${id}.jpg`" alt="" width="480" height="270">
                <span>{{ 'title' in item ? item.title : item.document.name }}<small>{{ t(exampleCategories[id as keyof typeof exampleCategories]) }}</small></span>
                <Check v-if="id === currentExample" />
              </button>
            </nav>
          </template>
        </div>
        <input ref="upload" type="file" accept=".json,application/json" :aria-label="t('Abrir un documento')" hidden @change="openFile">
      </div>
      <button v-if="motion" class="pop" :title="t('Ampliar el lienzo')" @click="wide = true"><ArrowUpRight /></button>
      <template v-else>
      <i class="gap" />
      <button class="icon" :aria-label="t('Deshacer')" :title="t('Deshacer (Ctrl Z)')" :disabled="loadingProject || !past.length" @click="run('undo')"><Undo2 /></button>
      <button class="icon" :aria-label="t('Rehacer')" :title="t('Rehacer (Ctrl Mayús Z)')" :disabled="loadingProject || !future.length" @click="run('redo')"><Redo2 /></button>
      <label class="project-title"><input :disabled="loadingProject" class="name" :title="t('Nombre del proyecto')" :aria-label="t('Nombre del proyecto')" :value="document.name" @change="run('update_document', { changes: { name: ($event.target as HTMLInputElement).value || null } })"><Pencil /></label>
      </template>
      <div id="canvas-tools" v-show="!motion" />
      <template v-if="!motion">
      <button v-if="large" class="icon motion-switch" :title="t('Editor de movimiento')" :aria-label="t('Editor de movimiento')" @click="motionMode = true; motionSide = true; if (!selection.layer) selectActiveMotion()"><PanelsTopLeft /></button>
      <small class="status" role="status">
        <template v-if="hasDrafts && !loadingProject">{{ t('Hay cambios de código sin aplicar') }}</template>
        <template v-else-if="saved && !loadingProject && !busy"><Check />{{ t('Guardado en este navegador') }}</template>
      </small>
      <select :aria-label="t('Idioma')" :title="t('Idioma')" :value="locale" @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"><option value="es">ES</option><option value="en">EN</option></select>
      <button class="icon" :aria-label="light ? t('Tema oscuro') : t('Tema claro')" :title="light ? t('Tema oscuro') : t('Tema claro')" @click="light = !light"><Moon v-if="light" /><Sun v-else /></button>
      <button class="primary" :title="t('Exportar HTML')" :aria-label="t('Exportar HTML')" :disabled="!bundle || loadingProject" @click="exportHtml"><Download /><span>{{ t('Exportar HTML') }}</span></button>
      </template>
    </header>

    <MotionWorkspace v-if="motion" :studio="studio" :guides="guides" v-model:collapsed="collapsed" v-model:side="motionSide" v-model:snap="snap"
      @standard="standard()" @design="standard('design')" @code="standard('code')" @export="exportHtml" @guides="guides = !guides" />
    <aside v-else class="left">
      <nav role="tablist" :aria-label="t('Contenido y biblioteca')">
        <button role="tab" :aria-selected="left === 'layers'" :tabindex="left === 'layers' ? 0 : -1" @click="left = 'layers'"><Layers />{{ t('Capas') }}</button>
        <button role="tab" :aria-selected="left === 'library'" :tabindex="left === 'library' ? 0 : -1" @click="left = 'library'"><LibraryBig />{{ t('Biblioteca') }}</button>
      </nav>
      <Outline @motion="tab = 'motion'; mobile = 'side'; bottom = 'time'; collapsed = false" :inert="loadingProject" v-if="left === 'layers'" :studio="studio" @code="openCode" @library="openLibrary" />
      <Library :inert="loadingProject" v-else :studio="studio" @added="mobile = 'main'" />
    </aside>

    <main :aria-busy="loadingProject || busy">
      <Canvas :motion="motion" :handles-visible="guides" v-model:magnet="snap" :inert="loadingProject" v-model:wide="wide" :studio="studio" @library="openLibrary" />
      <p v-if="error || failures.length" role="alert"><span>{{ [error, ...failures].filter(Boolean).join('\n') }}</span><button class="icon" :aria-label="t('Cerrar el aviso')" @click="error = ''; failures = []"><X /></button></p>
    </main>
    <LoadingStatus :project="loadingProject" :compiling="busy" :initial="!bundle" />

    <section v-if="!motion" class="dock" :inert="loadingProject">
      <div class="playback">
        <Transport :studio="studio" :playing="playing" @restart="restart" @toggle="toggle" />
      </div>
      <div v-show="!wide" class="dock-tabs">
        <nav role="tablist" :aria-label="t('Tiempo, señales y audio')">
          <button role="tab" :aria-selected="!collapsed && bottom === 'time'" :tabindex="bottom === 'time' ? 0 : -1" @click="bottom = 'time'; collapsed = false"><Clock3 />{{ t('Tiempo') }}</button>
          <button role="tab" :aria-selected="!collapsed && bottom === 'signals'" :tabindex="bottom === 'signals' ? 0 : -1" @click="bottom = 'signals'; collapsed = false"><Zap />{{ t('Señales') }}</button>
          <button role="tab" :aria-selected="!collapsed && bottom === 'audio'" :tabindex="bottom === 'audio' ? 0 : -1" @click="bottom = 'audio'; collapsed = false"><AudioLines />{{ t('Audio') }}</button>
        </nav>
        <div class="dock-actions">
          <button class="icon" :aria-label="audioLabel" :title="audioLabel" :aria-pressed="studio.audioEnabled.value && !!studio.volume.value" @click="sound"><Volume2 v-if="studio.audioEnabled.value && studio.volume.value" /><VolumeX v-else /></button>
          <button class="icon" :title="collapsed ? t('Mostrar panel inferior') : t('Ocultar panel inferior')" :aria-label="collapsed ? t('Mostrar panel inferior') : t('Ocultar panel inferior')" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><ChevronUp v-if="collapsed" /><ChevronDown v-else /></button>
        </div>
      </div>
      <div v-show="!wide && !collapsed" class="bottom">
        <Timeline v-if="bottom === 'time'" :studio="studio" />
        <Mixer v-else-if="bottom === 'audio'" :studio="studio" />
        <Signals v-else :studio="studio" />
      </div>
    </section>

    <aside v-show="!motion" class="side regular-side">
      <nav role="tablist" :aria-label="t('Panel')"><button v-for="[id, label] in tabs" :key="id" role="tab" :aria-selected="tab === id" :tabindex="tab === id ? 0 : -1" @click="tab = id">{{ t(label) }}</button></nav>
      <Inspector :inert="loadingProject" v-if="tab === 'design' || tab === 'motion'" :studio="studio" :view="tab" />
      <Control :inert="loadingProject" v-else-if="tab === 'control'" :studio="studio" :connected="connected" />
      <KeepAlive>
        <Code :inert="loadingProject" v-if="tab === 'code'" v-model="file" :studio="studio" @pick="pickFile" @drafts="hasDrafts = $event" />
      </KeepAlive>
    </aside>

    <PanelDividers :key="motion ? 'motion' : 'standard'" :side="!motion || motionSide" :motion="motion" v-if="!wide" :code="!motion && tab === 'code'" :collapsed="collapsed" :main="mobile === 'main'" />
    <nav class="places" :aria-label="t('Zona visible')">
      <button :aria-pressed="mobile === 'left'" @click="mobile = 'left'"><Layers />{{ t('Contenido') }}</button><button :aria-pressed="mobile === 'main'" @click="mobile = 'main'"><Eye />{{ t('Lienzo') }}</button><button :aria-pressed="mobile === 'side'" @click="mobile = 'side'"><SlidersHorizontal />{{ t('Editar') }}</button>
    </nav>

    <p v-if="notice" class="notice" role="status">{{ notice && t(notice) }}</p>
    <dialog ref="help" :aria-label="t('Atajos de teclado')" @click.self="help?.close()">
      <div>
        <header><h2>{{ t('Atajos de teclado') }}</h2><button class="icon" :aria-label="t('Cerrar')" @click="help?.close()"><X /></button></header>
        <dl><template v-for="[keys, action] in [['Ctrl Z', 'Deshacer'], ['Ctrl Mayús Z', 'Rehacer'], ['Ctrl S', embedded ? 'Guardar como JSON' : 'Guardar en este navegador'], ['Ctrl D', 'Duplicar la capa'], ['Supr', 'Eliminar la capa'], ['Flechas', 'Mover la capa 1 px, o cambiar de diapositiva si no hay capa elegida'], ['Mayús + flechas', 'Mover la capa 10 px'], ['Espacio', 'Reproducir o pausar; en una secuencia, avanzar'], ['Ctrl Enter', 'Aplicar el código'], ['Alt al arrastrar', 'Ignorar las guías']]" :key="keys"><dt>{{ t(keys as Message) }}</dt><dd>{{ t(action as Message) }}</dd></template></dl>
      </div>
    </dialog>
  </div>
</template>

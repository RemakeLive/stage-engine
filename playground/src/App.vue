<script setup lang="ts">
import { t, locale, setLocale, type Locale, type Message } from './i18n.ts'
import { ChevronDown, Clock3, Download, FilePlus2, FolderOpen, Keyboard, Layers, LibraryBig, Moon, AudioLines, Volume2, VolumeX, Redo2, Save, SlidersHorizontal, Sun, Undo2, X, Zap, Eye } from '@lucide/vue'
import { ChevronUp, Check, Pencil, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'
import type { StageDocument } from '../../src/index.ts'
import { bindKeyboard, type StagePlayer } from '../../src/player/index.ts'
import Control from './Control.vue'
import { connectControl } from './control.ts'
import Canvas from './Canvas.vue'
import { enabled as nativeEnabled, useWorkspace, Tree3D, Inspector3D } from './native3d/useWorkspace.ts'
import Code from './Code.vue'
import { pendingExample, recoverDrafts, saveDrafts, type Draft } from './drafts.ts'
import ProjectLinks from './ProjectLinks.vue'
import { projectTask } from './project-task.ts'
import { validId } from './project-api.ts'
import { committed, discardSnapshot, inlineLimit, prepareStorage, readSnapshot, recoverWrite, releaseSnapshot, reserveSnapshot, trackTab, writeLarge } from './large-project.ts'
import Inspector from './Inspector.vue'
import Library from './Library.vue'
import LoadingStatus from './LoadingStatus.vue'
import Outline from './Outline.vue'
import PanelDividers from './PanelDividers.vue'
import { isTimeline } from './position.ts'
import Signals from './Signals.vue'
import { createStudio } from './studio.ts'
import Transport from './Transport.vue'
import Mixer from './audio/Mixer.vue'
import Timeline from './Timeline.vue'

import { bindProject, embedded, showExamples } from './embed.ts'

const storage = 'stage-engine:document'
const studio = createStudio(embedded)
const { document, bundle, state, past, future, busy, failures, error, selection, run } = studio
const tab = ref<'design' | 'motion' | 'code' | 'control'>('design')
const left = ref<'layers' | 'library'>('layers')
const bottom = ref<'time' | 'signals' | 'audio'>('time')
const collapsed = ref(false)
const hideLeft = ref(false)
const hideSide = ref(false)
const leftAction = computed(() => t(hideLeft.value ? 'Mostrar panel de contenido' : 'Ocultar panel de contenido'))
const sideAction = computed(() => t(hideSide.value ? 'Mostrar inspector' : 'Ocultar inspector'))
const wide = ref(false)
const mobile = ref<'left' | 'main' | 'side'>('main')
const native = useWorkspace(studio, {
  embedded, toggle, help: () => help.value?.showModal(),
  opened() {
    left.value = 'layers'
    tab.value = 'design'
    bottom.value = 'time'
    mobile.value = 'main'
  },
})
const { active: in3D, panel: nativePanel } = native
const file = ref('')
const declaration = ref<{ name: string }>()
watch([file, tab, studio.projectRevision], () => { declaration.value = undefined }, { flush: 'sync' })
const drafts = shallowReactive(new Map<string, Draft>())
const hasDrafts = computed(() => drafts.size > 0)
watch(studio.projectRevision, () => drafts.clear(), { flush: 'sync' })
const connected = ref(false)
const menu = ref(false)
const help = ref<HTMLDialogElement>()
const projectButton = ref<HTMLButtonElement>()
const { currentExample } = studio
function browseExamples() {
  menu.value = true
  projectButton.value?.focus()
}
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
const saveConflict = ref<'saved' | 'failed' | ''>('')
const notice = ref<Message | ''>('')
const conflictMessage = computed<Message | ''>(() => {
  if (saveConflict.value === 'saved') return 'Otra pestaña guardó una versión distinta. Esta copia se guarda solo en esta pestaña. Para conservarla al cerrar, usa Proyecto → Guardar como JSON.'
  if (saveConflict.value === 'failed') return 'Otra pestaña guardó una versión distinta. No se pudo guardar esta copia. Usa Proyecto → Guardar como JSON.'
  return ''
})
function storedValue(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
const light = ref(storedValue('stage-engine:theme') === 'light')
const upload = ref<HTMLInputElement>()
const openingProject = ref(false)
const loadingProject = computed(() => studio.loading.value || openingProject.value)
const retry = ref('')
let initialized = false
watch([error, studio.projectRevision], () => { retry.value = '' }, { flush: 'sync' })
const tabs = [['design', 'Diseño'], ['motion', 'Movimiento'], ['code', 'Código'], ['control', 'Control']] as const
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const inSequence = computed(() => !!document.value.sequence?.scenes.includes(selection.scene))
const playing = computed(() => !!state.value?.playing && !state.value.ended)
let pendingSave: { source: StageDocument; file: StageDocument } | undefined
let savedSnapshot: string | null = null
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
  hideSide.value = false
  pickFile(name)
  tab.value = 'code'
  mobile.value = 'side'
}
function openDeclaration(component: string, name: string) {
  openCode(component)
  declaration.value = { name }
}
function openLibrary() {
  hideLeft.value = false
  wide.value = false
  left.value = 'library'
  mobile.value = 'left'
}
async function example(name: string) {
  closeProject()
  if (hasDrafts.value) {
    // Embedded editors run in an opaque frame without permission for modal dialogs.
    if (embedded) return say('Aplica o descarta tus cambios de código antes de abrir un ejemplo.')
    if (!window.confirm(t('¿Descartar los cambios de código sin aplicar y abrir el ejemplo?'))) return
  }
  retry.value = ''
  openingProject.value = true
  try {
    if (!await run('load_example', { name })) {
      if (error.value) retry.value = name
      return
    }
    bottom.value = document.value.scenes.some(scene => scene.audio?.length) ? 'audio' : 'time'
    mobile.value = 'main'
    await openNativeScene()
  } catch (failure) {
    error.value = (failure as Error).message
  } finally { openingProject.value = false }
}

// Enter only when the incoming project really is a single authored 3D layer.
// Mixed compositions open in their full 2D layout. Never add a layer on load.
async function openNativeScene() {
  const doc = document.value
  if (!nativeEnabled || embedded || doc.scenes.length !== 1 || doc.scenes[0]?.layers.length !== 1 ||
    doc.scenes[0].layers[0]?.component !== 'Stage3D') return
  const { nativeDocument } = await import('./native3d/bridge.ts')
  if (document.value !== doc || !nativeDocument(doc)) return
  await Promise.all([import('./native3d/Inspector.vue'), import('./native3d/Workspace.vue')])
  if (document.value === doc && await native.enter()) {
    native.seek(0)
    await studio.currentDocument()
  }
}
async function create() {
  closeProject()
  if (await run('new_document')) openLibrary()
}
async function save() {
  closeProject()
  // The embedded editor round-trips the host's document file exactly.
  const project = await (embedded ? studio.currentDocument() : studio.currentProject())
  const url = URL.createObjectURL(await projectTask({ kind: 'json', project }))
  Object.assign(globalThis.document.createElement('a'), { href: url, download: 'stage.json' }).click()
  URL.revokeObjectURL(url)
  if (hasDrafts.value) say('El JSON solo incluye los cambios aplicados.')
}
async function openFile(event: Event) {
  const input = event.target as HTMLInputElement
  const source = input.files?.[0]
  if (!source) return
  closeProject()
  mobile.value = 'main'
  openingProject.value = true
  try {
    if (await run('open_file', { file: source })) await openNativeScene()
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    openingProject.value = false
    input.value = ''
  }
}
async function exportHtml() {
  // A change can be queued by the field that just lost focus to the export button.
  await studio.currentDocument()
  if (studio.validationError.value) {
    error.value = studio.validationError.value
    return
  }
  if (await run('export_html')) say(hasDrafts.value ? 'El HTML solo incluye los cambios aplicados.' : 'Se solicitó la descarga del HTML.')
}
// A worker may be terminated on navigation. Keep the latest pending file
// available until publication. Emergency writes start on the page immediately.
function flushSave() {
  if (pendingSave) void store(pendingSave.file, pendingSave.source)
}
function onVisibility() {
  if (globalThis.document.visibilityState === 'hidden') flushSave()
}
function onPageHide() {
  flushSave()
  if (embedded || !initialized) return
  const project = studio.projectFile()
  // Typing a draft alone schedules no autosave. If another tab has since saved,
  // preserve this tab's applied document too, so reload can recover its drafts.
  if (hasDrafts.value && !currentExample.value && !saveConflict.value && storedValue(storage) !== savedSnapshot) {
    store(project, document.value)
  }
  saveDrafts(project, file.value, drafts, currentExample.value)
}
let saveRevision = 0
async function store(project: StageDocument, source: StageDocument, background = false) {
  clearTimeout(timer)
  if (embedded) return
  saved.value = false
  const revision = ++saveRevision
  let snapshot: string | null = null
  try {
    if (background) {
      const key = reserveSnapshot()
      try {
        snapshot = await projectTask({ kind: 'snapshot', key, project })
      } finally {
        releaseSnapshot(key)
      }
      if (revision !== saveRevision || pendingSave?.file !== project) return discardSnapshot(snapshot)
      pendingSave = undefined
    } else {
      const json = JSON.stringify(project)
      if (pendingSave?.file === project) pendingSave = undefined
      snapshot = json.length > inlineLimit
        ? await writeLarge(json, saveConflict.value ? undefined : savedSnapshot)
        : json
      if (revision !== saveRevision) return discardSnapshot(snapshot)
    }
    const shared = localStorage.getItem(storage)
    // A stale tab can keep editing and recovering its own copy without replacing the shared one.
    if (saveConflict.value || (shared !== savedSnapshot && shared !== snapshot)) {
      try {
        sessionStorage.setItem(storage, snapshot)
        committed()
        trackTab(storage, snapshot)
        saveConflict.value = 'saved'
      } catch {
        discardSnapshot(snapshot)
        committed()
        saveConflict.value = 'failed'
      }
      return
    }
    localStorage.setItem(storage, snapshot)
    committed()
    if (shared !== snapshot) discardSnapshot(shared)
    savedSnapshot = snapshot
    saved.value = source === document.value
  } catch {
    discardSnapshot(snapshot)
    if (revision !== saveRevision) return
    committed()
    say('No se pudo guardar. Usa Proyecto → Guardar como JSON.')
  }
}
function onStorage(event: StorageEvent) {
  if (event.storageArea === localStorage && (event.key === storage || event.key === null) && event.newValue !== savedSnapshot) {
    saved.value = false
  }
}
// An edited example is no longer the example. Reload the edited document instead.
watch(currentExample, name => {
  if (!embedded) history.replaceState(null, '', name ? `#${name}` : location.pathname + location.search)
})
watch(light, value => {
  globalThis.document.documentElement.dataset.theme = value ? 'light' : 'dark'
  try { localStorage.setItem('stage-engine:theme', value ? 'light' : 'dark') } catch { /* Session only. */ }
}, { immediate: true })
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
  if (inSequence.value && isTimeline(document.value)) await run('seek', { time: 0 })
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
async function shortcut(event: KeyboardEvent) {
  const key = event.key.toLowerCase()
  if (help.value?.open) return
  if (key === 'escape') {
    if (!menu.value && studio.objects.current && !(event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) {
      event.preventDefault()
      studio.objects.up()
      return
    }
    closeProject()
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
    // Commit the focused field, but keep Vue code drafts separate from the saved document.
    if (event.target instanceof HTMLInputElement || (event.target instanceof HTMLTextAreaElement && event.target.closest('.field'))) {
      event.target.blur()
      event.target.focus({ preventScroll: true })
    }
    if (embedded) return save()
    notice.value = ''
    await studio.currentDocument()
    if (error.value) return
    await store(studio.projectFile(), document.value)
    if (saved.value) say(hasDrafts.value ? 'Hay cambios de código sin aplicar' : 'Guardado en este navegador')
    return
  }
  if ((event.target as HTMLElement).closest('input, textarea, select, summary, [contenteditable]')) return
  // A 3D object is not a 2D layer selection for Delete, duplicate or nudge.
  // Leave toolbar activation, native form keys and the shared history intact.
  if (in3D.value && !(command && (key === 'z' || key === 'y'))) {
    if (command && key === 'd') event.preventDefault()
    if (['arrowleft', 'arrowright', 'home', 'pageup', 'pagedown', 'enter', ' '].includes(key)) {
      event.stopImmediatePropagation()
    }
    return
  }
  const place = selection.layer && { scene: selection.scene, layer: selection.layer }
  if (key === 'enter' && !command && selection.motion === null && studio.objects.items.length && !(event.target as HTMLElement).closest('button')) {
    event.preventDefault()
    studio.objects.down()
  } else if (command && (key === 'z' || key === 'y')) {
    event.preventDefault()
    run(event.shiftKey || key === 'y' ? 'redo' : 'undo')
  } else if (command && key === 'd' && place) {
    event.preventDefault()
    run('duplicate_layer', place)
  } else if ((key === 'delete' || key === 'backspace') && place && !studio.objects.current) {
    run('remove_layer', place)
  } else if (place && key.startsWith('arrow') && !(event.target as HTMLElement).closest('button')) {
    event.preventDefault()
    event.stopImmediatePropagation()
    const axis = key === 'arrowleft' || key === 'arrowright' ? 'x' : 'y'
    const step = (key === 'arrowleft' || key === 'arrowup' ? -1 : 1) * (event.shiftKey ? 10 : 1)
    run('nudge_layer', { ...place, axis, delta: step })
  } else if (key === ' ' && !document.value.sequence && !(event.target as HTMLElement).closest('button')) {
    event.preventDefault()
    toggle()
  }
}
const closeMenu = (event: Event) => { if (!(event.target as Element).closest('.project')) menu.value = false }

onMounted(async () => {
  const name = location.hash.slice(1)
  addEventListener('pagehide', onPageHide)
  addEventListener('keydown', shortcut)
  addEventListener('pointerdown', closeMenu)
  unbind = bindKeyboard({ next: () => run('next'), previous: () => run('previous'), goTo: () => run('go_to', { scene: document.value.sequence?.scenes[0] }) } as unknown as StagePlayer)
  if (embedded) {
    disconnect = bindProject(studio, () => tab.value === 'code' ? file.value : '')
    return
  }
  addEventListener('storage', onStorage)
  globalThis.document.addEventListener('visibilitychange', onVisibility)
  if (nativeEnabled) void prepareStorage().catch(() => {})
  const interrupted = await recoverWrite(storage)
  savedSnapshot = storedValue(storage)
  let stored: StageDocument | undefined
  let tabSnapshot: string | null = null
  try { tabSnapshot = sessionStorage.getItem(storage) } catch { /* The shared autosave is still available. */ }
  if (tabSnapshot) saveConflict.value = 'saved'
  trackTab(storage, tabSnapshot)
  try {
    const source = interrupted ?? await readSnapshot(tabSnapshot ?? savedSnapshot ?? 'null')
    stored = source.length > 1024 * 1024
      ? await projectTask({ kind: 'parse', source }) as StageDocument
      : JSON.parse(source)
  } catch { say('No se pudo leer el proyecto guardado.') }
  if (validId(name)) {
    const draft = pendingExample(name)
    if (draft && await run('set_document', { document: draft })) currentExample.value = name
    else await example(name)
  }
  if (!bundle.value) {
    const message = error.value
    if (stored && await run('set_document', { document: stored })) saved.value = !tabSnapshot && storedValue(storage) === savedSnapshot
    else await run('new_document')
    if (message) { error.value = message; retry.value = name }
    if (name) history.replaceState(null, '', location.pathname + location.search)
  }
  initialized = true
  const recovered = recoverDrafts(studio.projectFile(), drafts)
  if (recovered) {
    file.value = recovered
    tab.value = 'code'
    mobile.value = 'side'
  }
  // Opening a gallery preview must not replace the user's last autosave, even
  // when the previous edit is still waiting for the debounce timer.
  watch([past, studio.samples], () => {
    saved.value = false
    if (currentExample.value) return flushSave()
    pendingSave = { source: document.value, file: studio.projectFile() }
    clearTimeout(timer)
    if (nativeEnabled && document.value.components.Stage3D) {
      const { file, source } = pendingSave
      timer = setTimeout(async () => {
        // Let an already queued batch reach its last acknowledged revision.
        // A project switch flushes this pending file before showing an example.
        await studio.currentDocument()
        if (pendingSave?.file === file) void store(file, source, true)
      }, 120)
    } else timer = setTimeout(flushSave, 600)
  })
  disconnect = connectControl(studio, value => { connected.value = value })
})
onBeforeUnmount(() => {
  flushSave()
  clearTimeout(noticeTimer)
  removeEventListener('pagehide', onPageHide)
  removeEventListener('storage', onStorage)
  globalThis.document.removeEventListener('visibilitychange', onVisibility)
  removeEventListener('keydown', shortcut)
  removeEventListener('pointerdown', closeMenu)
  unbind()
  disconnect()
  studio.dispose()
})
</script>
<style src="./workspace.css"></style>

<template>
  <div class="app" :class="[`show-${wide ? 'main' : mobile}`, { wide, collapsed, 'hide-left': hideLeft, 'hide-side': hideSide, starting: loadingProject && !bundle }]" @keydown="navigateTabs">
    <header class="top">
      <h1><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 8h20v5H2zM6 14.5h24v5H6zM2 21h14v5H2z" /></svg><span>Stage Engine</span></h1>
      <div class="project" @focusout="onProjectBlur">
        <button ref="projectButton" :disabled="loadingProject" :aria-expanded="menu" aria-controls="project-menu" :aria-label="t('Proyecto')" @click="menu = !menu"><FolderOpen /><span>{{ t('Proyecto') }}</span><ChevronDown /></button>
        <div v-if="menu" :inert="loadingProject" id="project-menu" class="menu">
          <div class="file-actions">
            <button @click="create"><FilePlus2 />{{ t('Documento nuevo') }}</button>
            <button @click="upload!.click()"><FolderOpen />{{ t('Abrir un archivo JSON') }}</button>
            <button @click="save"><Save />{{ t('Guardar como JSON') }}</button>
            <button @click="closeProject(); help?.showModal()"><Keyboard />{{ t('Atajos de teclado') }}</button>
          </div>
          <ProjectLinks v-if="showExamples" :current="currentExample" @open="example" />
        </div>
        <input ref="upload" type="file" accept=".json,application/json" :aria-label="t('Abrir un documento')" hidden @change="openFile">
      </div>
      <i class="gap" />
      <button class="icon" :aria-label="t('Deshacer')" :title="t('Deshacer (Ctrl Z)')" :disabled="loadingProject || !past.length" @click="run('undo')"><Undo2 /></button>
      <button class="icon" :aria-label="t('Rehacer')" :title="t('Rehacer (Ctrl Mayús Z)')" :disabled="loadingProject || !future.length" @click="run('redo')"><Redo2 /></button>
      <button class="icon panel-toggle" aria-controls="content-panel" :aria-expanded="!hideLeft" :aria-label="leftAction" :title="leftAction" @click="hideLeft = !hideLeft"><PanelLeftOpen v-if="hideLeft" /><PanelLeftClose v-else /></button>
      <button class="icon panel-toggle" aria-controls="inspector-panel" :aria-expanded="!hideSide" :aria-label="sideAction" :title="sideAction" @click="hideSide = !hideSide"><PanelRightOpen v-if="hideSide" /><PanelRightClose v-else /></button>
      <label class="project-title"><input :disabled="loadingProject" class="name" :title="t('Nombre del proyecto')" :aria-label="t('Nombre del proyecto')" :value="document.name" @change="run('update_document', { changes: { name: ($event.target as HTMLInputElement).value || null } })"><Pencil /></label>
      <small class="status" role="status">
        <template v-if="hasDrafts && !loadingProject">{{ t('Hay cambios de código sin aplicar') }}</template>
        <template v-else-if="saved && !error && !loadingProject && !busy"><Check />{{ t('Guardado en este navegador') }}</template>
      </small>
      <select :aria-label="t('Idioma')" :title="t('Idioma')" :value="locale" @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"><option value="es">ES</option><option value="en">EN</option></select>
      <button class="icon" :aria-label="light ? t('Tema oscuro') : t('Tema claro')" :title="light ? t('Tema oscuro') : t('Tema claro')" @click="light = !light"><Moon v-if="light" /><Sun v-else /></button>
      <button class="primary" :title="t('Exportar HTML')" :aria-label="t('Exportar HTML')" :disabled="!bundle || loadingProject" @click="exportHtml"><Download /><span>{{ t('Exportar HTML') }}</span></button>
    </header>

    <aside id="content-panel" class="left">
      <nav role="tablist" :aria-label="t('Contenido y biblioteca')">
        <button role="tab" :aria-selected="left === 'layers'" :tabindex="left === 'layers' ? 0 : -1" @click="left = 'layers'"><Layers />{{ t('Capas') }}</button>
        <button role="tab" :aria-selected="left === 'library'" :tabindex="left === 'library' ? 0 : -1" @click="left = 'library'"><LibraryBig />{{ t('Biblioteca') }}</button>
      </nav>
      <Outline :inert="loadingProject" v-if="left === 'layers'" :studio="studio" @code="openCode" @library="openLibrary">
        <Tree3D v-if="in3D && nativePanel" v-bind="nativePanel" @select="native.select" @edit="native.edit" @error="native.report" />
      </Outline>
      <Library :inert="loadingProject" v-else :studio="studio" @added="mobile = 'main'" />
    </aside>

    <main id="canvas-panel" :aria-busy="loadingProject || busy">
      <Canvas :inert="loadingProject" v-model:wide="wide" :studio="studio" :show-examples="showExamples" @examples="browseExamples" @library="openLibrary" />
      <p v-if="error || failures.length" role="alert"><span>{{ [error, ...failures].filter(Boolean).join('\n') }}</span><button v-if="retry && error" :disabled="loadingProject" @click="example(retry)">{{ locale === 'es' ? 'Reintentar' : 'Retry' }}</button><button class="icon" :aria-label="t('Cerrar el aviso')" @click="error = ''; failures = []"><X /></button></p>
    </main>
    <div v-if="studio.transfer.value !== undefined" class="catalog-transfer">
      <span v-if="studio.transfer.value === 100">{{ locale === 'es' ? 'Preparando proyecto…' : 'Preparing project…' }}</span>
      <progress v-else :value="studio.transfer.value" max="100" :aria-label="t('Cargando proyecto…')" />
      <button @click="studio.cancelDownload">{{ locale === 'es' ? 'Cancelar' : 'Cancel' }}</button>
    </div>
    <LoadingStatus :project="loadingProject" :compiling="busy" :initial="!bundle" />

    <section class="dock" :inert="loadingProject">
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
          <button class="icon" :title="collapsed ? t('Mostrar panel inferior') : t('Ocultar panel inferior')" :aria-label="collapsed ? t('Mostrar panel inferior') : t('Ocultar panel inferior')" aria-controls="bottom-panel" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><ChevronUp v-if="collapsed" /><ChevronDown v-else /></button>
        </div>
      </div>
      <div v-show="!wide && !collapsed" id="bottom-panel" class="bottom">
        <Timeline v-if="bottom === 'time'" :studio="studio" :native-track="native.track.value" :native-end="native.extent.value" />
        <Mixer v-else-if="bottom === 'audio'" :key="`audio-${studio.projectRevision.value}`" :studio="studio" />
        <Signals v-else :key="studio.projectRevision.value" :studio="studio" />
      </div>
    </section>

    <aside id="inspector-panel" class="side">
      <nav role="tablist" :aria-label="t('Panel')"><button v-for="[id, label] in tabs" :key="id" role="tab" :aria-selected="tab === id" :tabindex="tab === id ? 0 : -1" @click="tab = id">{{ t(label) }}</button></nav>
      <Inspector3D v-if="tab === 'design' && in3D && nativePanel" :inert="loadingProject" v-bind="nativePanel"
        @select="native.select" @edit="native.edit" @seek="native.seek" @error="native.report" />
      <Inspector :inert="loadingProject" v-else-if="tab === 'design' || tab === 'motion'" :studio="studio" :view="tab" @declaration="openDeclaration" />
      <Control :inert="loadingProject" v-else-if="tab === 'control'" :studio="studio" :connected="connected" />
      <KeepAlive>
        <Code :inert="loadingProject" v-if="tab === 'code'" v-model="file" :declaration="declaration" :studio="studio" :drafts="drafts" @pick="pickFile" />
      </KeepAlive>
    </aside>

    <PanelDividers v-if="!wide" :code="tab === 'code'" :main="mobile === 'main'" :bottom="bottom"
      :collapsed="collapsed" :hide-left="hideLeft" :hide-side="hideSide" />
    <nav class="places" :aria-label="t('Zona visible')">
      <button :aria-pressed="mobile === 'left'" @click="mobile = 'left'"><Layers />{{ t('Contenido') }}</button><button :aria-pressed="mobile === 'main'" @click="mobile = 'main'"><Eye />{{ t('Lienzo') }}</button><button :aria-pressed="mobile === 'side'" @click="mobile = 'side'"><SlidersHorizontal />{{ t('Editar') }}</button>
    </nav>

    <p v-if="notice || conflictMessage" class="notice" :class="{ 'save-conflict': !notice }" role="status">{{ t((notice || conflictMessage) as Message) }}</p>
    <dialog ref="help" :aria-label="t('Atajos de teclado')" @click.self="help?.close()">
      <div>
        <header><h2>{{ t('Atajos de teclado') }}</h2><button class="icon" :aria-label="t('Cerrar')" @click="help?.close()"><X /></button></header>
        <template v-if="nativeEnabled && !embedded">
          <h2>{{ locale === 'es' ? 'Con el foco en la vista 3D' : 'With the 3D viewport focused' }}</h2>
          <dl>
            <dt>W / E / R</dt><dd>{{ locale === 'es' ? 'Mover, girar o escalar' : 'Move, rotate or scale' }}</dd>
            <dt>Q / S</dt><dd>{{ locale === 'es' ? 'Cambiar ejes / ajustar' : 'Switch axes / snap' }}</dd>
            <dt>F / C</dt><dd>{{ locale === 'es' ? 'Encuadrar / volver a cámara' : 'Frame selection / return to camera' }}</dd>
            <dt>K / Esc</dt><dd>{{ locale === 'es' ? 'Alternar clave / cancelar arrastre' : 'Toggle key / cancel drag' }}</dd>
          </dl>
        </template>
        <dl><template v-for="[keys, action] in [['Ctrl Z', 'Deshacer'], ['Ctrl Mayús Z', 'Rehacer'], ['Ctrl S', embedded ? 'Guardar como JSON' : 'Guardar en este navegador'], ['Ctrl D', 'Duplicar la capa'], ['Supr', 'Eliminar la capa'], ['Flechas', 'Mover la capa 1 px, o cambiar de diapositiva si no hay capa elegida'], ['Mayús + flechas', 'Mover la capa 10 px'], ['Espacio', 'Reproducir o pausar; en una secuencia, avanzar'], ['Ctrl Enter', 'Aplicar el código'], ['Alt al arrastrar', 'Ignorar las guías']]" :key="keys"><dt>{{ t(keys as Message) }}</dt><dd>{{ t(action as Message) }}</dd></template></dl>
      </div>
    </dialog>
  </div>
</template>

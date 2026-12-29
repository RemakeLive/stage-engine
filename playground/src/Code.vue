<script setup lang="ts">
import { t } from './i18n.ts'
import { Check, Pencil, Undo2 } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import type { StageDocument } from '../../src/index.ts'
import Field from './Field.vue'
import { labelOf } from './colors.ts'
import { shortenStyles } from './commands.ts'
import { highlight } from './highlight.ts'
import { mergeComponentDraft, mergeDraft, type Draft } from './drafts.ts'
import type { Studio } from './studio.ts'

const { studio, drafts, declaration } = defineProps<{ studio: Studio; drafts: Map<string, Draft>; declaration?: { name: string } }>()
const emit = defineEmits<{ pick: [name: string] }>()
const file = defineModel<string>({ required: true })
const { document, bundle, selection, run } = studio
const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
const layer = computed(() => scene.value?.layers.find(row => row.id === selection.layer && row.component === file.value))
const uses = computed(() => document.value.scenes.reduce((count, row) =>
  count + row.layers.filter(item => item.component === file.value).length, 0))
const pending = ref('')
let active = true
const view = ref<'source' | 'code' | 'css'>('source')
const input = ref<HTMLTextAreaElement>()
const editor = ref<HTMLElement>()
const control = computed(() => {
  const controls = document.value.components[file.value]?.controls
  if (declaration && controls && Object.hasOwn(controls, declaration.name)) return controls[declaration.name]
})
const defaultRevision = ref(0)
async function setDefault(value: unknown) {
  const current = control.value
  if (!current || !declaration) return
  if (current.type === 'boolean') value = !!value
  if (value === current.default) return
  const id = file.value
  const { name } = declaration
  const committed = await run('set_control_default', { id, name, value }, studio.projectRevision.value)
  if (!committed) defaultRevision.value++
}

const files = computed(() => [...Object.keys(document.value.components), 'document.json'])
const isDocument = computed(() => file.value === 'document.json')
function source(doc: StageDocument, id: string) {
  if (id !== 'document.json') return doc.components[id]?.source
  const { components, ...rest } = doc
  return JSON.stringify({ ...rest, ...(rest.styles && { styles: shortenStyles(rest.styles) }) }, null, 2)
}
const saved = computed(() => source(document.value, file.value) ?? '')
const draft = computed(() => drafts.get(file.value))
const conflict = computed(() => draft.value && draft.value.base !== saved.value)
function discardDraft() {
  drafts.delete(file.value)
  if (isDocument.value) studio.clearDraftValidation()
}
const text = computed({
  get: () => draft.value?.text ?? saved.value,
  set(value: string) {
    if (value === saved.value) discardDraft()
    else drafts.set(file.value, { base: draft.value?.base ?? saved.value, text: value })
  },
})
const compiled = computed(() => (view.value === 'source' ? '' : (bundle.value?.components[file.value]?.[view.value] ?? '')))
const shown = computed(() => (view.value === 'source' ? text.value : compiled.value))
const colored = computed(() => `${highlight(shown.value)}\n`)
// Selection changes never overwrite pending edits, even when two files are identical.
onBeforeUnmount(() => {
  active = false
  studio.clearDraftValidation()
})
watch(document, (next, previous) => {
  // rename_component keeps the same source and position, including on undo/redo.
  function renamed(id: string) {
    if (!previous || next.components[id]) return
    const names = Object.keys(previous.components)
    const updated = Object.keys(next.components)
    if (names.length !== updated.length) return
    const to = updated[names.indexOf(id)]
    if (to && !previous.components[to] && next.components[to]?.source === previous.components[id]?.source) return to
  }
  for (const [id, item] of drafts) {
    const current = source(next, id)
    if (current !== undefined && current !== item.text) continue
    const to = renamed(id)
    if (to) drafts.set(to, item)
    drafts.delete(id)
  }
  if (!files.value.includes(file.value)) file.value = renamed(file.value) ?? files.value[0]!
}, { immediate: true })
const renaming = ref(false)
const nameInput = ref<HTMLInputElement>()
watch(file, () => { view.value = 'source'; renaming.value = false })
async function editName() {
  renaming.value = true
  await nextTick()
  nameInput.value?.select()
}

// The code tab is kept alive. Wait for its actual textarea and search the open draft,
// never the last compiled component or a file the user has already switched away from.
const missing = ref(false)
watch(() => declaration, async (request, _, onCleanup) => {
  missing.value = false
  if (!request) return
  const { name } = request
  const id = file.value
  const source = text.value
  let cancelled = false
  onCleanup(() => { cancelled = true })
  view.value = 'source'
  await nextTick()
  const lookup = await import('./declaration.ts').catch(() => undefined)
  const field = input.value
  const pane = editor.value
  if (cancelled || !field?.isConnected || !pane || file.value !== id || text.value !== source || view.value !== 'source') return
  const range = lookup?.declaration(field.value, name)
  if (!range) {
    missing.value = true
    return
  }
  field.focus({ preventScroll: true })
  field.setSelectionRange(range.start, range.end)
  const lines = field.value.slice(0, range.start).split('\n')
  const style = getComputedStyle(field)
  const lineHeight = parseFloat(style.lineHeight)
  const column = lines.at(-1)!.replaceAll('\t', '  ').length
  pane.scrollTop = (lines.length - 1) * lineHeight - pane.clientHeight / 3
  pane.scrollLeft = column * parseFloat(style.fontSize) * .6 - pane.clientWidth / 3
}, { immediate: true })

// A text replacement may briefly remove the whole label. Avoid compiling
// that intermediate template, or scanning a large SFC on every keystroke.
let warmup: ReturnType<typeof setTimeout> | undefined
onDeactivated(() => clearTimeout(warmup))
onBeforeUnmount(() => clearTimeout(warmup))
function edited() {
  missing.value = false
  clearTimeout(warmup)
  if (isDocument.value) return
  const id = file.value, value = input.value!.value
  warmup = setTimeout(() => {
    if (file.value === id && draft.value?.text === value) studio.prepareCompiler(id, value)
  }, 250)
}

async function apply() {
  const id = file.value
  if (pending.value || !draft.value) return
  clearTimeout(warmup)
  pending.value = id
  try {
    // Clicking Apply can also commit another focused field. Check its result first.
    await studio.currentDocument()
    if (file.value !== id || !draft.value) return
    const origin = document.value
    const item = draft.value
    const valid = () => document.value === origin && drafts.get(id) === item
    const overwrite = t('El archivo cambió. ¿Sobrescribir los cambios con este borrador?')
    let done: boolean
    if (isDocument.value) {
      const { document: merged, conflicts } = mergeDraft(JSON.parse(item.base), JSON.parse(item.text), JSON.parse(saved.value))
      if (conflicts.length && !window.confirm(t('Campos en conflicto: {paths}', { paths: conflicts.join(', ') }) + '\n' + overwrite)) return
      done = await run('set_document', { document: { ...(merged as object), components: origin.components } }, valid)
    } else {
      let source = item.text
      if (conflict.value) {
        const merged = mergeComponentDraft(item, saved.value)
        if (!merged) {
          if (!window.confirm(overwrite)) return
        } else {
          const blocks = merged.conflicts.map(name => '<' + name + '>').join(', ')
          if (blocks && !window.confirm(t('¿Usar el borrador en los bloques en conflicto de {file} ({blocks})?', { file: id + '.vue', blocks }))) return
          source = merged.source
        }
      }
      done = await run('set_component', { id, source }, valid)
    }
    // An edit made during compilation belongs to a newer draft.
    if (done && drafts.get(id) === item) drafts.delete(id)
  } catch (failure) {
    studio.error.value = `document.json: ${(failure as Error).message}`
  } finally {
    pending.value = ''
    if (id === 'document.json' && !active) studio.clearDraftValidation()
  }
}
function indent() {
  if (pending.value === file.value) return
  const { selectionStart, selectionEnd } = input.value!
  input.value!.setRangeText('  ', selectionStart, selectionEnd, 'end')
  text.value = input.value!.value
  edited()
}
async function rename(event: Event) {
  if (!renaming.value) return
  renaming.value = false
  const field = event.target as HTMLInputElement
  const to = field.value.trim()
  const id = file.value
  field.value = id
  if (!to || to === id || pending.value) return
  pending.value = id
  await run('rename_component', { id, to })
  pending.value = ''
}
</script>

<template>
  <section class="code" :aria-label="t('Código')">
    <div class="files">
      <div v-if="layer" class="source-layer" role="group" :aria-label="t('Capa')">
        <i class="label" :style="{ '--label': labelOf(scene, layer.id) }" />
        <span :title="layer.name ?? layer.id">{{ layer.name ?? layer.id }}</span>
        <b aria-hidden="true">/</b>
      </div>
      <input v-if="renaming" ref="nameInput" :aria-label="t('Nombre del componente')" :value="file"
        @blur="rename" @keydown.enter.prevent="nameInput?.blur()" @keydown.esc.stop.prevent="renaming = false" />
      <select v-else :value="file" :aria-label="t('Archivo')" @change="emit('pick', ($event.target as HTMLSelectElement).value)">
        <option v-for="name in files" :key="name" :value="name">{{ name === 'document.json' ? name : `${name}.vue` }}{{ drafts.has(name) ? ' •' : '' }}</option>
      </select>
      <button v-if="!isDocument && !renaming" class="icon" :disabled="!!pending" :aria-label="t('Renombrar componente')" :title="t('Renombrar componente')" @click="editName"><Pencil /></button>
    </div>
    <small v-if="uses > 1" class="shared" role="status">{{ t('Compartido por {count} capas', { count: uses }) }}</small>
    <div v-if="!isDocument" class="switch" role="group" :aria-label="t('Vista del archivo')">
      <button :aria-pressed="view === 'source'" @click="view = 'source'">Vue</button><button :aria-pressed="view === 'code'" @click="view = 'code'">Vize · JS</button><button :aria-pressed="view === 'css'" @click="view = 'css'">WindRust · CSS</button>
    </div>
    <div v-if="declaration && control && view === 'source'" class="declaration">
      <Field :key="defaultRevision" :label="t('Predeterminado de {name}', { name: declaration.name })" :value="control.default"
        :type="control.type === 'boolean' ? 'checkbox' : control.type === 'option' ? 'select' : control.type"
        :min="control.type === 'number' ? control.min : undefined" :max="control.type === 'number' ? control.max : undefined"
        :step="control.type === 'number' ? control.step : undefined" :options="control.type === 'option' ? control.options : undefined"
        @change="setDefault" />
      <small>{{ t('Se aplica a las capas que heredan este valor.') }}</small>
    </div>
    <small v-if="declaration && missing && view === 'source'" role="status">{{ t('No se encontró una declaración estática en este borrador.') }}</small>
    <div :key="file" ref="editor" class="editor">
      <div class="lines">
        <ol aria-hidden="true"><li v-for="n in shown.split('\n').length" :key="n">{{ n }}</li></ol>
        <div class="text">
          <pre aria-hidden="true" v-html="colored" />
          <textarea v-if="view === 'source'" ref="input" v-model="text" :readonly="pending === file" :aria-label="t('Código fuente')" wrap="off" spellcheck="false" @input="edited" @keydown.tab.exact.prevent="indent" @keydown.ctrl.enter.prevent="apply" @keydown.meta.enter.prevent="apply" />
        </div>
      </div>
    </div>
    <footer>
      <small v-if="!isDocument && uses > 1" :title="t('{count} líneas', { count: shown.split('\n').length })">{{ t('Vue · {count} capas', { count: uses }) }}</small>
      <small v-else>{{ t('{count} líneas', { count: shown.split('\n').length }) }}</small>
      <small v-if="draft" class="draft">
        • {{ t(conflict ? 'El archivo cambió' : 'Sin aplicar') }}
        <button v-if="conflict" class="icon" :disabled="!!pending" :aria-label="t('Descartar borrador')" :title="t('Descartar borrador')" @click="discardDraft"><Undo2 /></button>
      </small>
      <button class="primary" :disabled="!!pending || !draft" title="Ctrl + Enter" @click="apply"><Check />{{ t('Aplicar') }}</button>
    </footer>
  </section>
</template>

<style scoped>
.code { container-type: inline-size }
.files, .source-layer { display: flex; align-items: center; gap: 8px; min-width: 0 }
.files :is(select, input) { flex: 1; min-width: 0 }
.source-layer { max-width: 46%; font-weight: 650 }
.source-layer i { flex: none }
.shared { margin-top: -6px }
.source-layer b { color: var(--muted); font-weight: 400 }
.source-layer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.declaration { display: grid; gap: 3px; padding: 8px; border-radius: 6px; background: var(--field) }
.declaration :deep(.field) { grid-template-columns: minmax(0, 1fr) minmax(64px, 38%) }
.declaration :deep(.field > span:first-child) { overflow-wrap: anywhere; white-space: normal }
.editor { min-height: 86px }
.draft { display: flex; align-items: center; color: var(--accent-text) }
</style>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { catalog, loadEntry, thumbnail, transferBytes, validId, type Project } from '../../../playground/src/project-api.ts'
import { locale, setLocale } from './i18n.ts'
import type { AuthoringProject } from './scene-authoring.ts'
import type Editor from './SceneEditor.vue'

const lang = (es:string,en:string) => locale.value === 'es' ? es : en
const editor = shallowRef<typeof Editor>()
const active = shallowRef<AuthoringProject>()
const items = shallowRef<Project[]>([])
const selected = shallowRef<Project>()
const loading = ref(false), received = ref(0), error = ref('')
const requested = new URLSearchParams(location.search).get('project')
let current: AbortController | undefined
function cancel() {
  current?.abort()
  current = undefined
  loading.value = false
  selected.value = undefined
}
onBeforeUnmount(cancel)

async function start(id: string | null) {
  cancel()
  const job = current = new AbortController()
  const signal = AbortSignal.any([job.signal, AbortSignal.timeout(90000)])
  loading.value = true
  received.value = 0
  error.value = ''
  try {
    if (id !== null && !validId(id)) throw Error()
    const list = await catalog(signal)
    signal.throwIfAborted()
    items.value = list
    if (id === null) return
    const item = list.find(row => row.id === id || row.tour?.id === id)
    if (!item) throw Error()
    selected.value = item
    const [{data, entry}, reader, component] = await Promise.all([
      loadEntry(item, signal, (n, row) => {
        if (current !== job || !('editor' in row) || row.editor !== 'stage-3d') return
        selected.value = row
        received.value = n
      }),
      import('./project.ts'), import('./SceneEditor.vue'),
    ])
    signal.throwIfAborted()
    if (!('editor' in entry) || entry.editor !== 'stage-3d') throw Error()
    const project = reader.fromCatalog(data, entry.duration, entry.title[locale.value], entry.format, entry.credits, entry.layerName)
    signal.throwIfAborted()
    editor.value = component.default
    active.value = project
  } catch {
    if (job.signal.aborted) return
    job.abort()
    error.value = lang('No se pudo verificar o abrir el proyecto. Revisa tu conexión.', 'Could not load or verify this project. Check your connection.')
  } finally {
    if (current === job) loading.value = false
  }
}
async function openLocal(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  cancel()
  const job = current = new AbortController()
  loading.value = true
  error.value = ''
  try {
    if (file.size > 64 * 1024 * 1024) throw Error()
    const [reader, component, text] = await Promise.all([import('./project.ts'), import('./SceneEditor.vue'), file.text()])
    if (current !== job) return
    active.value = reader.openProject(JSON.parse(text))
    editor.value = component.default
  } catch {
    if (current !== job) return
    error.value = lang('Elige un JSON guardado en Stage 3D.', 'Choose a JSON file saved in Stage 3D.')
  } finally {
    if (current === job) loading.value = false
  }
}
void start(requested)
</script>

<template>
  <component v-if="editor && active" :is="editor" :initial="active" />
  <main v-else class="gallery">
    <header>
      <a href="../">← Stage Engine</a>
      <select :value="locale" :aria-label="lang('Idioma','Language')" @change="setLocale(locale === 'es' ? 'en' : 'es')">
        <option value="en">English</option><option value="es">Español</option>
      </select>
    </header>
    <h1>Stage 3D</h1>
    <section v-if="loading">
      <h2 role="status">{{ selected ? selected.title[locale] : lang('Buscando proyectos…','Finding projects…') }}</h2>
      <progress v-if="selected" :aria-label="lang('Descarga','Download')" :max="transferBytes(selected)" :value="received" />
      <p v-if="selected">{{ received === transferBytes(selected) ? lang('Preparando escena…','Preparing scene…') : (received / 1048576).toFixed(1) + ' / ' + (transferBytes(selected) / 1048576).toFixed(1) + ' MiB' }}</p>
      <button @click="cancel">{{ lang('Cancelar','Cancel') }}</button>
    </section>
    <template v-else>
      <p v-if="error" role="alert">{{ error }}</p>
      <button v-if="error || !items.length" @click="start(requested)">{{ lang('Reintentar','Retry') }}</button>
      <a v-if="requested" href="./">{{ lang('Ver todos','All projects') }}</a>
      <p v-if="!error && items.length">{{ lang('Elige un proyecto para editar una copia. Guarda los cambios con Exportar Stage.', 'Choose a project to edit a copy. Save changes with Export Stage.') }}</p>
      <nav>
        <a v-for="item in items" :key="item.id" :href="'?project=' + item.id">
          <img :src="thumbnail(item)" alt="" loading="lazy" referrerpolicy="no-referrer">
          <strong>{{ item.title[locale] }}</strong> · {{ item.duration/1000 }} s · {{ (transferBytes(item)/1048576).toFixed(1) }} MiB
          <p>{{ item.description[locale] }}</p>
        </a>
      </nav>
      <label>{{ lang('Abrir un proyecto guardado','Open a saved project') }} <input type="file" accept=".json" @change="openLocal"></label>
    </template>
  </main>
</template>

<style scoped>
.gallery { margin:auto; padding: clamp(18px,5vw,70px); max-width:1180px; font-size:16px }
nav a { overflow-wrap:anywhere }
header { display:flex; align-items:center; justify-content:space-between }
h1 { margin:44px 0 12px; font-size:clamp(38px,6vw,72px); letter-spacing:-.04em }
a { color:#80e8d3; text-decoration:none }
p { color:var(--muted); margin:10px 0 18px }
nav { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr)); gap:20px; margin:28px 0 }
nav a { background:var(--panel); padding:15px; border-radius:14px; color:var(--text) }
nav a:hover { background:var(--hover) }
img { width:100%; aspect-ratio:16/9; object-fit:cover; border-radius:8px; display:block; margin-bottom:15px }
progress { width:100%; margin-top:18px; accent-color:#80e8d3 }
button { margin-right:14px }
label { display:grid; gap:6px }
</style>

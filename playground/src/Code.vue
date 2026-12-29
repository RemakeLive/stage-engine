<script setup lang="ts">
import { t } from './i18n.ts'
import { Check } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { shortenStyles } from './commands.ts'
import { highlight } from './highlight.ts'
import type { Studio } from './studio.ts'

const { studio } = defineProps<{ studio: Studio }>()
const file = defineModel<string>({ required: true })
const { document, bundle, run } = studio
const text = ref('')
const view = ref<'source' | 'code' | 'css'>('source')
const input = ref<HTMLTextAreaElement>()
const files = computed(() => [...Object.keys(document.value.components), 'document.json'])
const isDocument = computed(() => file.value === 'document.json')
const saved = computed(() => {
  const { components, ...rest } = document.value
  if (!isDocument.value) return components[file.value]?.source ?? ''
  return JSON.stringify({ ...rest, ...(rest.styles && { styles: shortenStyles(rest.styles) }) }, null, 2)
})
const compiled = computed(() => (view.value === 'source' ? '' : (bundle.value?.components[file.value]?.[view.value] ?? '')))
const shown = computed(() => (view.value === 'source' ? text.value : compiled.value))
const colored = computed(() => `${highlight(shown.value)}\n`)
const changed = computed(() => text.value !== saved.value)
watch(files, list => { if (!list.includes(file.value)) file.value = list[0]! }, { immediate: true })
watch(saved, value => { text.value = value }, { immediate: true })
watch(file, () => { view.value = 'source' })

function edited() {
  if (!isDocument.value) studio.prepareCompiler(file.value, input.value!.value)
}

async function apply() {
  if (!isDocument.value) return run('set_component', { id: file.value, source: text.value })
  try {
    await run('set_document', { document: { ...JSON.parse(text.value), components: document.value.components } })
  } catch (failure) {
    studio.error.value = `document.json: ${(failure as Error).message}`
  }
}
function indent() {
  const { selectionStart, selectionEnd } = input.value!
  input.value!.setRangeText('  ', selectionStart, selectionEnd, 'end')
  text.value = input.value!.value
  edited()
}
function rename(event: Event) {
  const to = (event.target as HTMLInputElement).value
  const id = file.value
  if (to && to !== id) run('rename_component', { id, to }).then(done => { if (done) file.value = to })
}
</script>

<template>
  <section class="code" :aria-label="t('Código')">
    <div class="files">
      <select v-model="file" :aria-label="t('Archivo')"><option v-for="name in files" :key="name" :value="name">{{ name === 'document.json' ? name : `${name}.vue` }}</option></select>
      <input v-if="!isDocument" :key="file" :aria-label="t('Nombre del componente')" :title="t('Nombre del componente')" :value="file" @change="rename">
    </div>
    <div v-if="!isDocument" class="switch" role="group" :aria-label="t('Vista del archivo')">
      <button :aria-pressed="view === 'source'" @click="view = 'source'">Vue</button><button :aria-pressed="view === 'code'" @click="view = 'code'">Vize · JS</button><button :aria-pressed="view === 'css'" @click="view = 'css'">WindRust · CSS</button>
    </div>
    <div class="editor">
      <div class="lines">
        <ol aria-hidden="true"><li v-for="n in shown.split('\n').length" :key="n">{{ n }}</li></ol>
        <div class="text">
          <pre aria-hidden="true" v-html="colored" />
          <textarea v-if="view === 'source'" ref="input" v-model="text" :aria-label="t('Código fuente')" wrap="off" spellcheck="false" @input="edited" @keydown.tab.exact.prevent="indent" @keydown.ctrl.enter.prevent="apply" @keydown.meta.enter.prevent="apply" />
        </div>
      </div>
    </div>
    <footer><small>{{ t('{count} líneas', { count: shown.split('\n').length }) }}</small><button class="primary" :disabled="!changed" title="Ctrl + Enter" @click="apply"><Check />{{ t('Aplicar') }}</button></footer>
  </section>
</template>

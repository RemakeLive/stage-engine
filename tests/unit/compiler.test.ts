import { beforeAll, expect, test } from 'vitest'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import { createStudioCompiler, createWorkerCompiler } from '../../src/compiler/client.ts'
import type { StageCompiler } from '../../src/compiler/index.ts'

let compiler: StageCompiler
beforeAll(async () => { compiler = await createNodeCompiler() })

const doc = (source: string, theme?: string) => ({
  version: 1, width: 100, height: 100, theme, components: { card: { source } },
  scenes: [{ id: 'main', layers: [{ id: 'card', component: 'card' }] }],
})

test('a worker that fails before the first compile rejects later calls', async () => {
  const worker = new EventTarget() as Worker
  const client = createWorkerCompiler(worker)
  worker.dispatchEvent(new Event('error'))
  await expect(client.compile({})).rejects.toThrow('The compiler worker failed to load')
})

test('Studio passes plain documents directly while the public worker accepts proxies', async () => {
  for (const studio of [false, true]) {
    const worker = new EventTarget() as Worker
    const input = doc('<template>test</template>')
    let received: unknown
    worker.terminate = () => {}
    worker.postMessage = (message: { id: number; document: unknown }) => {
      received = message.document
      const { id } = structuredClone(message)
      worker.dispatchEvent(new MessageEvent('message', { data: { id, bundle: {} } }))
    }
    const client = studio ? createStudioCompiler(worker) : createWorkerCompiler(worker)
    await client.compile(studio ? input : new Proxy(input, {}))
    expect(received).toEqual(input)
    expect(received === input).toBe(studio)
    client.dispose()
  }
})

test('compiles Vue and only the utilities in use', async () => {
  const bundle = await compiler.compile(doc(`<script setup lang="ts">
defineProps<{ n: number }>()
</script>
<template><b class="alert flex" :class="{ 'text-white': n > 0, 'bg-brand': n }">{{ n }}</b></template>
<style scoped>.alert { color: red }</style>`, '@theme { --color-brand: #f05; }'))
  const { code, css, scopeId } = bundle.components.card!
  expect(css).toContain('.flex')
  expect(css).toContain('.text-white')
  expect(css).toContain('.bg-brand')
  expect(css).toContain(`.alert[${scopeId}]`)
  expect(code).not.toMatch(/^\s*(import|export)\s/m)
  expect(() => new Function(`return ${code}`)).not.toThrow()
  expect(JSON.stringify(bundle)).not.toContain('defineProps<')
})

test('names the component that fails', async () => {
  await expect(compiler.compile(doc('<template><b></template>'))).rejects.toMatchObject({ name: 'CompileError', component: 'card' })
  await expect(compiler.compile(doc('<script setup>const = 1</script><template><b/></template>'))).rejects.toMatchObject({ component: 'card' })
})

test('links extra modules and rejects unknown ones', async () => {
  const source = `<script setup>import { value } from 'extra'</script><template>{{ value }}</template>`
  await expect(compiler.compile(doc(source))).rejects.toThrow('cannot resolve "extra"')
  const bundle = await compiler.compile(doc(source), { modules: { extra: 'export const value = 7' } })
  const exports: Record<string, unknown> = {}
  new Function(`return ${bundle.modules.extra}`)()(() => ({}), exports)
  expect(exports.value).toBe(7)
})

test('object v-bind emits the same utilities as class and :class, without unrelated attributes', async () => {
  const css = async (attrs: string) => (await compiler.compile(doc(`<template><div ${attrs}>Card</div></template>`))).components.card!.css
  const direct = await css('class="flex gap-4 p-4"')
  expect(direct).toContain('.flex')
  expect(await css(`:class="'flex gap-4 p-4'"`)).toBe(direct)
  expect(await css(`v-bind="{ title: 'grid', class: 'flex gap-4 p-4', hidden: false }"`)).toBe(direct)
  const edited = await css(`v-bind="{ 'class': ['grid', { 'p-2': enabled }], title: 'flex', id: neverRun() }"`)
  expect(edited).toContain('.grid')
  expect(edited).toContain('.p-2')
  expect(edited).not.toContain('.flex')
  expect(edited).not.toContain('.gap-4')
})

test('SFC syntax diagnostics identify the authored line and column after multibyte text', async () => {
  const malformed = '<!-- café -->\n<template>\n  <h1>Señal</h1>\n  <b>Radio\n</template>'
  await expect(compiler.compile(doc(malformed))).rejects.toThrow('card:4:3: Element is missing end tag.')
  await expect(compiler.compile(doc('<script setup>\nconst x = ;\n</script><template><b/></template>'))).rejects.toThrow('card:2:11:')
})

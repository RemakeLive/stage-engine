import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import { exportHtml } from '../../src/export.ts'

test('edited v-bind utilities survive HTML export with the other attributes', async ({ page }, info) => {
  const compiler = await createNodeCompiler()
  const compile = (classes: string) => compiler.compile({
    version: 1, width: 400, height: 400,
    components: { card: { source: `<template><div v-bind="{ title: 'card', class: '${classes}' }">Card</div></template>` } },
    scenes: [{ id: 'main', start: 'load', layers: [{ id: 'card', component: 'card' }] }],
  })
  await compile('grid gap-2 p-2')
  const file = info.outputPath('card.html')
  await writeFile(file, exportHtml(await compile('flex gap-4 p-4')))
  await page.goto(pathToFileURL(file).href)
  const card = page.frameLocator('iframe').getByTitle('card')
  await expect(card).toHaveCSS('display', 'flex')
  await expect(card).toHaveCSS('gap', '16px')
  await expect(card).toHaveCSS('padding', '16px')
})

test('a Vue setup reads the current value of a mutable export in standalone HTML', async ({ page }, info) => {
  const compiler = await createNodeCompiler()
  const source = `<script setup>
import { count, inc, read } from 'counter'
inc()
const value = count + "/" + read()
</script>
<template><div>{{ value }}</div></template>`
  const bundle = await compiler.compile({
    version: 1, width: 400, height: 400, components: { card: { source } },
    scenes: [{ id: 'main', start: 'load', layers: [{ id: 'card', component: 'card' }] }],
  }, { modules: { counter: 'export let count = 0; export function inc() { count++ } export function read() { return count }' } })
  const file = info.outputPath('counter.html')
  await writeFile(file, exportHtml(bundle))
  await page.goto(pathToFileURL(file).href)
  await expect(page.frameLocator('iframe').getByText('1/1', { exact: true })).toBeVisible()
})

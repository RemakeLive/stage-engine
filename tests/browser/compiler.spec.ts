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

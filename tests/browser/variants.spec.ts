import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const run = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

test('an authored variant can follow a signal without capturing its payload or changing other instances', async ({ page, browser }, info) => {
  test.setTimeout(90000)
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const scene = 'main'
  const left = { scene, layer: 'left' }, right = { scene, layer: 'right' }
  await run(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Card: {
      source: '<script setup>defineProps(["text","size"])</script><template><b>{{ text }} / {{ size }}</b></template>',
      controls: { size: { label: 'Size', type: 'number', default: 10 } },
    } },
    scenes: [{ id: scene, start: { signal: 'card' }, layers: [
      { id: 'left', component: 'Card', width: 400, props: { text: 'Left', size: 20 } },
      { id: 'right', component: 'Card', x: 400, width: 400, props: { text: { $from: 'name' } } },
    ] }],
  } })
  const signal = (style: string) => run(page, 'send_signal', { name: 'card', data: { name: 'Right', style } })
  await run(page, 'pause')
  await signal('missing')
  await run(page, 'select', left)
  await page.getByRole('tab', { name: 'Diseño' }).click()
  const panel = page.locator('.variants')
  await panel.locator('summary').click()
  await panel.getByLabel('Id de variante').fill('large')
  await panel.getByRole('button', { name: 'Guardar y aplicar' }).click()
  await expect(panel.getByRole('combobox', { name: 'Variante', exact: true })).toHaveValue('large')
  const frame = page.frameLocator('.stage iframe')
  await expect(frame.locator('[data-layer=left] b')).toHaveText('Left / 20')
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Right / 10')
  await run(page, 'select', right)
  await panel.locator('summary').click()
  await panel.getByLabel('Variante desde la señal').fill('style')
  await panel.getByLabel('Variante desde la señal').press('Enter')
  await expect(panel.getByLabel('Variante de reserva')).toHaveValue('')
  await signal('large')
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Right / 20')
  await expect(page.locator('[data-property=size] input[type=number]')).toHaveValue('20')
  expect((await run(page, 'get_controls', right)).size.value).toBe(20)
  await run(page, 'set_control', { ...right, name: 'size', value: 35 })
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Right / 35')
  await expect(frame.locator('[data-layer=left] b')).toHaveText('Left / 20')
  await run(page, 'undo')
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Right / 20')
  await signal('missing')
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Right / 10')
  expect((await run(page, 'get_state')).selection).toMatchObject(right)
  const [download] = await Promise.all([page.waitForEvent('download'), run(page, 'export_html')])
  const file = info.outputPath('variants.html')
  await download.saveAs(file)
  const offline = await browser.newPage()
  try {
    await offline.context().setOffline(true)
    await offline.goto(pathToFileURL(file).href)
    await offline.waitForFunction(() => 'stage' in window)
    for (const [style, size] of [['large', 20], ['missing', 10]] as const) {
      await offline.evaluate(style => (window as any).stage.signal('card', { style, name: 'HTML' }), style)
      await expect(offline.frameLocator('iframe').locator('[data-layer=right] b')).toHaveText('HTML / ' + size)
    }
  } finally { await offline.close() }
})

test('a late font and changing ES/EN text keep the authored stack boxes', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await run(page, 'set_document', { document: {
    version: 1, width: 1080, height: 1920,
    components: { Text: {
      source: '<script setup>defineProps(["text","size"])</script><template><span style="font-family: Late, serif" :style="{ fontSize: size + `px` }">{{ text }}</span></template>',
      controls: { size: { type: 'number', default: 20 } },
    } },
    variants: [{ id: 'big', component: 'Text', values: { size: 40 } }],
    scenes: [{ id: 'story', start: { signal: 'story' }, layers: [
      { id: 'title', component: 'Text', variant: { $from: 'variant' }, width: 360, height: 250, props: { text: { $from: 'title' } } },
      { id: 'cta', component: 'Text', width: 200, height: 50, props: { text: 'CTA' } },
    ], groups: [{ id: 'labels', flow: 'column', gap: 30, layers: ['title', 'cta'] }] }],
  } })
  const frame = page.frameLocator('.stage iframe')
  const cta = frame.locator('[data-layer=cta]')
  await run(page, 'pause')
  const show = (title: string, variant: string) => run(page, 'send_signal', { name: 'story', data: { title, variant } })
  await show('Madrid', 'big')
  await expect(frame.locator('[data-layer=title] span')).toHaveCSS('font-size', '40px')
  await expect(cta).toHaveCSS('top', '280px')
  const { readFile } = await import('node:fs/promises')
  const file = await readFile('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')
  await cta.evaluate(async (_, encoded) => {
    const face = new FontFace('Late', Uint8Array.from(atob(encoded), char => char.charCodeAt(0)))
    document.fonts.add(await face.load())
    await document.fonts.ready
  }, file.toString('base64'))
  for (const text of ['Un titular con suficiente texto para abarcar varias líneas', 'A longer title that wraps across several lines', 'Home']) {
    await show(text, 'unknown')
    await expect(frame.locator('[data-layer=title] span')).toHaveText(text)
    await expect(frame.locator('[data-layer=title] span')).toHaveCSS('font-size', '20px')
    await expect(cta).toHaveCSS('top', '280px')
  }
})

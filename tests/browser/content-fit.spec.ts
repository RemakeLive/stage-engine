import { expect, test, type Page } from './catalog.ts'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const call = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

const documentFor = (signal = false) => ({
  version: 1, width: 800, height: 600,
  components: { Text: {
    source: '<script setup>defineProps(["text"])</script><template><span style="font: 24px/30px Late, monospace">{{ text }}</span></template>',
  } },
  scenes: [{ id: 'main', start: signal ? { signal: 'story' } : 'load', layers: [
    { id: 'title', component: 'Text', width: 220, height: 180, fitContent: signal, props: { text: signal ? { $from: 'title' } : 'WWWWW' } },
    { id: 'cta', component: 'Text', width: 90, height: 30, props: { text: 'Next' } },
  ], groups: [{ id: 'cards', flow: signal ? 'column' : 'row', gap: 16, layers: ['title', 'cta'] }] }],
})

async function start(page: Page, project = documentFor()) {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'set_document', { document: project })
  await call(page, 'pause')
}

test('content fitting reflows on a late font, updates the editor and retains the authored fallback', async ({ page }) => {
  await start(page)
  const frame = page.frameLocator('.stage iframe')
  const title = frame.locator('[data-layer=title]')
  const sibling = frame.locator('[data-layer=cta]')
  await expect(sibling).toHaveCSS('left', '236px')
  await call(page, 'select', { scene: 'main', layer: 'title' })
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByLabel('Ajustar al contenido').check()
  const width = () => title.evaluate(el => parseFloat(getComputedStyle(el).width))
  await expect.poll(width).toBeLessThan(160)
  const before = await width()
  const font = await readFile('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')
  await title.evaluate(async (_, data) => {
    const face = new FontFace('Late', Uint8Array.from(atob(data), c => c.charCodeAt(0)))
    document.fonts.add(await face.load())
    await document.fonts.ready
  }, font.toString('base64'))
  await expect.poll(width).toBeGreaterThan(before + 5)
  const edge = (await width()) + 16
  const left = () => sibling.evaluate(el => parseFloat(getComputedStyle(el).left))
  await expect.poll(left).toBeCloseTo(edge, 2)
  const target = { scene: 'main', layer: 'cta' }
  await call(page, 'select', target)
  await expect.poll(() => page.getByLabel('X', { exact: true }).evaluate((el: HTMLInputElement) => el.valueAsNumber)).toBeCloseTo(edge, 2)
  await call(page, 'nudge_layer', { ...target, axis: 'x', delta: 37 })
  await expect.poll(left).toBeCloseTo(edge + 37, 2)
  await call(page, 'undo')
  await expect.poll(left).toBeCloseTo(edge, 2)
  expect((await call(page, 'get_document')).scenes[0].layers[0]).toMatchObject({ fitContent: true, width: 220, height: 180 })
  await call(page, 'update_layer', { scene: 'main', layer: 'title', changes: { fitContent: false } })
  await expect(sibling).toHaveCSS('left', '236px')
})

test('signal text wraps to its limit and moves its sibling identically in editor and standalone HTML', async ({ page }, info) => {
  await start(page, documentFor(true))
  const labels = ['Hola', 'Un titular muy largo que abarca varias líneas', 'English text with anunusuallylongwordthatmustwrap', 'Home']
  const poses = async (offline: boolean) => {
    const result: number[] = []
    const frame = page.frameLocator('iframe')
    const title = frame.locator('[data-layer=title]')
    const cta = frame.locator('[data-layer=cta]')
    for (const label of labels) {
      if (offline) await page.evaluate(title => (window as any).stage.signal('story', { title }), label)
      else await call(page, 'send_signal', { name: 'story', data: { title: label } })
      await expect(title.locator('span')).toHaveText(label)
      const content = title.locator('.stage-root')
      const height = await content.evaluate(el => el.clientHeight)
      expect(height).toBeGreaterThanOrEqual(label.length > 10 ? 60 : 30)
      expect(await content.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(220)
      await expect(cta).toHaveCSS('top', height + 16 + 'px')
      result.push(height)
    }
    return result
  }
  const live = await poses(false)
  expect(live[0]).toBe(30)
  expect(live.at(-1)).toBe(30)
  const pending = page.waitForEvent('download')
  await call(page, 'export_html')
  const file = info.outputPath('auto.html')
  await (await pending).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => 'stage' in window)
  expect(await poses(true)).toEqual(live)
})

test('overlapping instances reflow independently after changing a format-specific width', async ({ page }) => {
  const project = documentFor(true)
  const scene = project.scenes[0]!
  Object.assign(scene, { overlap: 'stack' })
  Object.assign(scene.layers[0]!, { fitContent: false, layouts: { '800x600': { fitContent: true } } })
  await start(page, project)
  for (const title of ['Hi', '12345678901234567890']) await call(page, 'send_signal', { name: 'story', data: { title } })
  const frame = page.frameLocator('iframe')
  const siblings = frame.locator('[data-layer=cta]')
  await expect(siblings).toHaveCount(2)
  await expect(siblings.first()).toHaveCSS('top', '46px')
  await expect(siblings.last()).toHaveCSS('top', '76px')
  // The same layer sits below two titles with different measured heights.
  await call(page, 'select', { scene: 'main', layer: 'cta' })
  const handle = page.locator('.canvas .box.chosen span')
  await handle.hover()
  const rect = (await handle.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(rect.x + 100, rect.y + 80)
  await expect(siblings.last()).not.toHaveCSS('top', '76px')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(siblings.last()).toHaveCSS('top', '76px')
  await expect(siblings.first()).toHaveCSS('top', '46px')
  // Reversing the drag to its exact origin also leaves no commit to trigger a reflow.
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  await page.keyboard.down('Alt')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y + 50)
  await expect(siblings.last()).not.toHaveCSS('top', '76px')
  await page.mouse.move(x, y)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(siblings.first()).toHaveCSS('top', '46px')
  await expect(siblings.last()).toHaveCSS('top', '76px')
  await call(page, 'update_layer', { scene: 'main', layer: 'title', changes: { width: 50 } })
  const last = frame.locator('[data-layer=title]').last()
  await expect(last).toHaveCSS('width', '50px')
  const height = await last.evaluate(el => el.clientHeight)
  expect(height).toBeGreaterThan(120)
  await expect(siblings.last()).toHaveCSS('top', height + 16 + 'px')
  await expect(siblings.first()).toHaveCSS('top', '46px')
  const layer = (await call(page, 'get_document')).scenes[0].layers[0]
  expect(layer).toMatchObject({ fitContent: false, width: 220, layouts: { '800x600': { fitContent: true, width: 50 } } })
  await call(page, 'undo')
  await expect(siblings.last()).toHaveCSS('top', '76px')
})

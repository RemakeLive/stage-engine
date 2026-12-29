import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const call = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

test('group members stay editable in a rotated stack and preserve portrait order in offline HTML', async ({ page, browser }, info) => {
  test.setTimeout(90000)
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'set_document', { document: {
    version: 1, width: 1920, height: 1080,
    components: { Card: { source: '<script setup>defineProps(["text"])</script><template><b style="background:blue">{{ text }}</b></template>' } },
    scenes: [{ id: 'main', start: 'load', layers: [
      { id: 'title', component: 'Card', width: 300, height: 100, x: 90, y: 100, props: { text: 'Título' } },
      { id: 'cta', component: 'Card', width: 100, height: 80, x: 450, y: 800, props: { text: 'Ver' } },
    ] }],
  } })
  await call(page, 'pause')
  await call(page, 'select', { scene: 'main', layer: 'title' })
  await page.getByRole('tab', { name: 'Diseño' }).click()
  const panel = page.locator('.group-layout')
  const layer = (page: Page, id: string) => page.frameLocator('.stage iframe').locator('[data-layer=' + id + ']')
  const title = layer(page, 'title'), cta = layer(page, 'cta')
  await panel.locator('summary').click()
  await panel.getByRole('checkbox', { name: 'cta' }).check()
  await panel.getByRole('button', { name: 'Crear grupo' }).click()
  await expect(title).toHaveCSS('left', '90px')
  await panel.getByLabel('Distribución').selectOption('row')
  await expect(cta).toHaveCSS('left', '300px')
  const field = async (name: string, value: string) => {
    const input = panel.getByLabel(name, { exact: true })
    await input.fill(value)
    await input.press('Enter')
  }
  await field('Separación', '20')
  await expect(cta).toHaveCSS('left', '320px')
  const size = page.getByLabel('Formato del lienzo')
  await size.selectOption('1')
  await panel.getByRole('button', { name: 'Ajustar grupo solo en este formato' }).click()
  await panel.getByLabel('Distribución').selectOption('column')
  await panel.getByLabel('Invertir orden').check()
  await expect(title).toHaveCSS('top', '100px')
  await field('Grupo X', '640')
  await field('Grupo Y', '500')
  await field('Giro del grupo', '90')
  await expect(title).toHaveCSS('left', '340px')
  await expect(title).toHaveCSS('top', '600px')
  await expect(cta).toHaveCSS('left', '550px')
  const before = await call(page, 'get_document')
  const label = page.locator('.canvas .box.chosen span')
  const box = (await label.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 55, box.y + box.height / 2 + 20, { steps: 3 })
  await page.mouse.up()
  await expect.poll(() => title.evaluate(el => parseFloat(getComputedStyle(el).left))).toBeGreaterThan(390)
  await expect(cta).toHaveCSS('left', '550px')
  await call(page, 'undo')
  expect(await call(page, 'get_document')).toEqual(before)
  await expect(title).toHaveCSS('left', '340px')
  await size.selectOption('2')
  await expect(cta).toHaveCSS('left', '320px')
  await size.selectOption('1')
  const download = page.waitForEvent('download')
  await call(page, 'export_html')
  const path = info.outputPath('group.html')
  await (await download).saveAs(path)
  const offline = await browser.newPage()
  try {
    await offline.context().setOffline(true)
    await offline.goto(pathToFileURL(path).href)
    for (const [id, left] of [['title', '340px'], ['cta', '550px']] as const) {
      await expect(offline.frameLocator('iframe').locator('[data-layer=' + id + ']')).toHaveCSS('left', left)
    }
  } finally { await offline.close() }
  await panel.getByRole('button', { name: 'Desagrupar' }).click()
  await expect(panel.locator('summary')).toContainText('Agrupar capas')
  await expect(title).toHaveCSS('top', '600px')
  await size.selectOption('0')
  await expect(cta).toHaveCSS('left', '320px')
})

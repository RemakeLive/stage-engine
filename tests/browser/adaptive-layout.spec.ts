import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { StageDocument } from '../../src/index.ts'

const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

const title = { scene: 'main', layer: 'title' }
const project: StageDocument = {
  version: 1, width: 1920, height: 1080, name: 'Layout test',
  components: { Label: { source: '<script setup>defineProps(["text"])</script><template><div style="font:40px/1.25 sans-serif;background:#ddd">{{ text }}</div></template>' } },
  scenes: [{ id: 'main', start: { signal: 'notice' }, layers: [
    { id: 'title', component: 'Label', x: 80, y: 120, width: 800, height: 240, props: { text: { $from: 'title' } },
      motions: [{ duration: 1000, ease: 'linear', properties: { opacity: [0, 1] } }] },
    { id: 'cta', component: 'Label', x: 80, y: 650, width: 360, height: 100, props: { text: 'CTA' } },
  ] }],
}
const layer = (page: Page) => page.frameLocator('iframe').locator('[data-layer=title]')
const current = async (page: Page) => ((await command(page, 'get_document')) as StageDocument).scenes[0]!.layers[0]!
async function show(page: Page, text: string) {
  await command(page, 'pause')
  await command(page, 'send_signal', { name: 'notice', data: { title: text } })
  await command(page, 'seek', { scene: 'main', time: 500 })
  await command(page, 'select', title)
  await expect(layer(page).locator('.stage-root')).toHaveText(text)
}

async function field(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true })
  await input.fill(value)
  await input.press('Enter')
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await command(page, 'set_document', { document: project })
  await show(page, 'Edición especial')
})

test('portrait-only edits survive a JSON round trip and all three exported formats play offline', async ({ page, browser }, info) => {
  test.setTimeout(90_000)
  const size = page.getByLabel('Formato del lienzo')
  const local = page.locator('.layout-scope')
  await size.selectOption('1')
  await local.getByRole('button', { name: 'Ajustar 1080 × 1920' }).click()
  await expect(local).toContainText('Solo 1080 × 1920')
  await field(page, 'X', '150')
  await expect(layer(page)).toHaveCSS('left', '150px')
  await field(page, 'Ancho', '600')
  await expect(layer(page)).toHaveCSS('width', '600px')
  await expect(page.frameLocator('iframe').locator('[data-layer=cta]')).toHaveCSS('left', '80px')
  await size.selectOption('2')
  await expect(local).toContainText('Base compartida')
  await field(page, 'Y', '190')
  await expect(layer(page)).toHaveCSS('top', '190px')
  expect(await current(page)).toEqual({ ...project.scenes[0]!.layers[0], y: 190, layouts: { '1080x1920': { x: 150, width: 600 } } })
  await expect(layer(page).locator('.stage-root')).toHaveText('Edición especial')
  await expect(layer(page).locator('.stage-root')).toHaveCSS('opacity', '0.5')

  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Guardar como JSON' }).click()
  const file = info.outputPath('layout.json')
  await (await saved).saveAs(file)
  await command(page, 'new_document')
  await page.getByLabel('Abrir un documento', { exact: true }).setInputFiles(file)
  await expect(page.getByRole('textbox', { name: 'Nombre del proyecto' })).toHaveValue('Layout test')
  const message = 'A much longer headline with dynamic text that must wrap differently on a narrow canvas'
  await show(page, message)

  const offline = await browser.newPage()
  try {
    await offline.context().setOffline(true)
    for (const [format, x, width] of [['0', 80, 800], ['2', 80, 800], ['1', 150, 600]] as const) {
      await size.selectOption(format)
      const file = info.outputPath('layout-' + format + '.html')
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Exportar HTML' }).click()
      await (await download).saveAs(file)
      await offline.goto(pathToFileURL(file).href)
      await offline.waitForFunction(() => 'stage' in window)
      await offline.evaluate(text => {
        const { stage } = window as any
        stage.pause()
        stage.signal('notice', { title: text })
        stage.seek(500, 'main')
      }, message)
      for (const target of [page, offline]) {
        await expect(layer(target)).toHaveCSS('left', x + 'px')
        await expect(layer(target)).toHaveCSS('width', width + 'px')
        await expect(layer(target)).toHaveCSS('top', '190px')
        await expect(layer(target).locator('.stage-root')).toHaveCSS('opacity', '0.5')
        await expect(layer(target).locator('.stage-root')).toHaveText(message)
      }
      expect((await command(page, 'get_state')).selection).toMatchObject(title)
    }
  } finally { await offline.close() }

  await local.getByRole('button', { name: 'Heredar X' }).click()
  await expect(layer(page)).toHaveCSS('left', '80px')
  await expect(layer(page)).toHaveCSS('width', '600px')
  await local.getByRole('button', { name: 'Restablecer' }).click()
  await expect(layer(page)).toHaveCSS('width', '800px')
  expect((await current(page)).layouts).toBeUndefined()
  await command(page, 'undo')
  await expect(layer(page)).toHaveCSS('width', '600px')
})

test('a direct drag and keyboard nudges begin from the resolved box without changing the base', async ({ page }) => {
  await command(page, 'set_layer_layout', { ...title, changes: { x: 300, y: 250 } })
  const box = page.locator('.canvas .box.chosen')
  await expect(layer(page)).toHaveCSS('left', '300px')
  const start = (await box.boundingBox())!
  await page.mouse.move(start.x + 35, start.y + 20)
  await page.mouse.down()
  await page.mouse.move(start.x + 35 + start.width / 8, start.y + 20, { steps: 6 })
  await page.mouse.up()
  const moved = (await current(page)).layouts!['1920x1080']!.x!
  expect(Math.abs(moved - 400)).toBeLessThan(4)
  await page.locator('body').press('Shift+ArrowRight')
  await expect(layer(page)).toHaveCSS('left', moved + 10 + 'px')
  await command(page, 'undo')
  await command(page, 'undo')
  await expect(layer(page)).toHaveCSS('left', '300px')
  expect((await current(page)).x).toBe(80)
  await page.getByLabel('Formato del lienzo').selectOption('1')
  await expect(layer(page)).toHaveCSS('left', '80px')
})

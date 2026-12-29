import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.waitForFunction(() => 'stageControl' in window)
})

test('drafts follow their file across selection and rename, and stay out of new projects', async ({ page }) => {
  const file = page.getByLabel('Archivo', { exact: true })
  const source = page.getByLabel('Código fuente')
  await file.selectOption('station')
  const draft = (await source.inputValue()).replace('RADIO FM', 'Radio local')
  await source.fill(draft)
  await expect(page.locator('.code').getByText('Sin aplicar')).toBeVisible()
  await expect(page.locator('.top .status')).toHaveText('Hay cambios de código sin aplicar')
  await page.locator('.outline .layers').getByRole('button', { name: 'dial', exact: true }).click()
  await expect(file).toHaveValue('dial')
  await expect(source).not.toHaveValue(draft)
  await file.selectOption('station')
  await expect(source).toHaveValue(draft)
  await page.getByRole('button', { name: 'Renombrar componente' }).click()
  const rename = page.getByLabel('Nombre del componente', { exact: true })
  await rename.fill('radio')
  await rename.press('Tab')
  await expect(file).toHaveValue('radio', { timeout: 30_000 })
  await expect(source).toHaveValue(draft)
  await page.evaluate(() => (window as any).stageControl.execute('undo'))
  await expect(file).toHaveValue('station')
  await expect(source).toHaveValue(draft)
  await page.evaluate(() => (window as any).stageControl.execute('load_example', { name: 'animation' }))
  await expect(source).toHaveValue(/RADIO FM/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
})

test('a JSON draft cannot silently overwrite concurrent inspector edits', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = (await source.inputValue()).replace('Onda Corta', 'Borrador')
  await source.fill(draft)
  const title = page.getByLabel('Nombre del proyecto')
  await title.fill('Otro nombre')
  await title.press('Tab')
  await expect(page.getByText('El archivo cambió')).toBeVisible()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(source).toHaveValue(draft)
  await page.getByRole('button', { name: 'Descartar borrador' }).click()
  await expect(source).toHaveValue(/Otro nombre/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
})

test('applying an in-editor JSON draft restores its own embedded CSS assets', async ({ page }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><desc>${'Embedded SVG '.repeat(12)}</desc></svg>`
  const css = `.image { background-image: url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}") }`
  await page.evaluate(styles => (window as any).stageControl.execute('update_document', { changes: { styles } }), css)
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const original = await source.inputValue()
  expect(JSON.parse(original).styles).toBe('.image { background-image: url("embedded-1") }')
  await source.fill(original.replace('Onda Corta', 'Edited project'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Edited project')
  expect(await page.evaluate(() => (window as any).stageControl.execute('get_document', { sources: true })))
    .toMatchObject({ name: 'Edited project', styles: css })
})

test('editing an imported JSON preserves literal URLs that match embedded CSS aliases', async ({ page }) => {
  const original = await page.evaluate(() => (window as any).stageControl.execute('get_document', { sources: true }))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><desc>${'Embedded SVG '.repeat(12)}</desc></svg>`
  const css = `.image { background-image: url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}") }\n.literal { background-image: url("embedded-1") }`
  await page.locator('input[type=file][accept*=json]').setInputFiles({
    name: 'literal-css.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...original, styles: css })),
  })
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('stage-engine:document') ?? 'null'))
  await expect.poll(stored).toMatchObject({ styles: css })

  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = JSON.parse(await source.inputValue())
  expect(draft.styles).toBe('.image { background-image: url("embedded-2") }\n.literal { background-image: url("embedded-1") }')
  await source.fill(JSON.stringify({ ...draft, name: 'Edited title' }, null, 2))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect.poll(stored).toMatchObject({ name: 'Edited title', styles: css })

  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Guardar como JSON', { exact: true }).click(),
  ])
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({ name: 'Edited title', styles: css })
})

test('visual, Vue, JSON and CLI edits survive reload, component rename, save and offline export', async ({ page, baseURL }, info) => {
  test.setTimeout(75_000)
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { pathToFileURL } = await import('node:url')
  const call = async (name: string, args: object = {}) => JSON.parse((await promisify(execFile)(process.execPath,
    ['--experimental-strip-types', 'src/cli.ts', 'call', name, JSON.stringify(args), '--url', baseURL + '/control'])).stdout)

  const target = { scene: 'main', layer: 'left' }
  const original = '<script setup>defineProps(["gap", "ink"])</script><template><b>Card {{ gap }} {{ ink }}</b></template>'
  const controls = {
    gap: { type: 'number', min: 0, max: 80, default: 10, step: 1 },
    ink: { type: 'color', default: '#ffffff' },
  }
  await call('set_document', { document: {
    version: 1, width: 640, height: 480, components: { Box: { source: original, controls } },
    scenes: [{ id: 'main', start: 'load', layers: [
      { id: 'left', component: 'Box' }, { id: 'right', component: 'Box', x: 300 },
    ] }],
  } })
  await call('select', target)
  const preview = page.frameLocator('.stage iframe')
  const left = preview.locator('[data-layer=left] b')
  const right = preview.locator('[data-layer=right] b')
  const source = page.getByLabel('Código fuente')
  const file = page.getByLabel('Archivo', { exact: true })
  const apply = page.getByRole('button', { name: 'Aplicar' })
  const code = page.getByRole('tab', { name: 'Código' })
  const design = page.getByRole('tab', { name: 'Diseño' })

  await design.click()
  const gap = page.locator('[data-property=gap] input[type=number]')
  await gap.fill('18')
  await gap.press('Enter')
  await expect(left).toHaveText('Card 18 #ffffff')
  await expect(right).toHaveText('Card 10 #ffffff')
  await code.click()
  await file.selectOption('Box')
  await expect(source).toHaveValue(original)
  const template = original.replace('Card {{', 'Caja {{')
  await source.fill(template)
  await file.selectOption('document.json')
  const draft = JSON.parse(await source.inputValue())
  expect(draft.scenes[0].layers[0].props).toEqual({ gap: 18 })
  draft.scenes[0].layers[0].props.gap = 24
  const text = JSON.stringify(draft, null, 2)
  await source.fill(text)
  await design.click()
  await call('set_control', { ...target, name: 'ink', value: '#225588' })
  await expect(left).toHaveText('Card 18 #225588')

  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await expect(file).toHaveValue('document.json')
  await expect(source).toHaveValue(text)
  await expect(left).toHaveText('Card 18 #225588')
  await file.selectOption('Box')
  await expect(source).toHaveValue(template)
  await call('rename_component', { id: 'Box', to: 'Tile' })
  await expect(file).toHaveValue('Tile')
  await call('undo')
  await expect(file).toHaveValue('Box')
  await expect(source).toHaveValue(template)
  await call('redo')
  await expect(file).toHaveValue('Tile')
  const updated = { ...controls, gap: { ...controls.gap, default: 36 } }
  await call('set_component', { id: 'Tile', source: original, controls: updated })
  await expect(right).toHaveText('Card 36 #ffffff')
  await expect(left).toHaveText('Card 18 #225588')
  await apply.click()
  await expect(left).toHaveText('Caja 18 #225588')
  await file.selectOption('document.json')
  const dialogs: string[] = []
  page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.accept() })
  await apply.click()
  await expect(left).toHaveText('Caja 24 #225588')
  await expect(right).toHaveText('Caja 36 #ffffff')
  expect(dialogs).toEqual([])
  const expected = await call('get_document', { sources: true })
  expect(expected.components.Tile).toEqual({ source: template, controls: updated })
  expect(expected.scenes[0].layers).toEqual([
    { id: 'left', component: 'Tile', props: { gap: 24, ink: '#225588' } },
    { id: 'right', component: 'Tile', x: 300 },
  ])
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByText('Guardar como JSON', { exact: true }).click()])
  const saved = await readFile(await json.path()!)
  expect(JSON.parse(saved.toString())).toEqual(expected)
  await call('new_document')
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'two.json', mimeType: 'application/json', buffer: saved })
  await expect(left).toHaveText('Caja 24 #225588')
  expect(await call('get_document', { sources: true })).toEqual(expected)
  const [html] = await Promise.all([page.waitForEvent('download'), call('export_html')])
  const output = info.outputPath('round-trip.html')
  await html.saveAs(output)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(output).href)
  await expect(page.frameLocator('iframe').locator('[data-layer=left] b')).toHaveText('Caja 24 #225588')
  await expect(page.frameLocator('iframe').locator('[data-layer=right] b')).toHaveText('Caja 36 #ffffff')
})

test('confirming a conflicting JSON field keeps independent inspector edits', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = JSON.parse(await source.inputValue())
  await source.fill(JSON.stringify({ ...draft, name: 'My draft' }))
  await page.evaluate(() => (window as any).stageControl.execute('update_document', { changes: { name: 'CLI title', width: 1280 } }))
  let prompt = ''
  page.once('dialog', async dialog => { prompt = dialog.message(); await dialog.accept() })
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(source).toHaveValue(/My draft/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
  expect(prompt).toContain('Campos en conflicto: name')
  expect(JSON.parse(await source.inputValue())).toMatchObject({ name: 'My draft', width: 1280 })
})

test('a syntax error points to the authored file and keeps the last successful render', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const source = page.getByLabel('Código fuente')
  const current = await source.inputValue()
  const radio = page.frameLocator('.stage iframe').locator('[data-layer=title] header')
  await expect(radio).toContainText('RADIO FM')
  await source.fill('<template>\n  <b>Draft\n</template>')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByRole('alert')).toContainText('station:2:3:', { timeout: 20000 })
  await expect(radio).toContainText('RADIO FM')
  await expect(source).toHaveValue(/Draft/)
  await source.fill(current.replace('RADIO FM', 'Radio local'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(radio).toContainText('Radio local')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

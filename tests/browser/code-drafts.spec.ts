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

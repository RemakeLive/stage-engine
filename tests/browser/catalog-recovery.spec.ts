import { readFile } from 'node:fs/promises'
import type { Directory } from '../../playground/src/project-api.ts'
import type { StageDocument } from '../../src/index.ts'
import { expect, test } from './catalog.ts'

test('a retired project file refreshes the gallery once and opens the latest source on the first click', async ({
  page,
}) => {
  const index: Directory = JSON.parse(await readFile('.tmp/catalog/dist/api/v2/projects.json', 'utf8'))
  const latest = index.projects.find((row) => row.id === 'animation')!
  const sha256 = '0'.repeat(64)
  const retired = {
    ...latest,
    sha256,
    file: `animation-${sha256}.bin`,
    title: { en: 'Old station', es: 'Emisora anterior' },
    duration: 1000,
  }
  const headers = { 'access-control-allow-origin': '*' }
  const requests: string[] = []
  await page.route('**/api/v2/projects.json', (route) => {
    requests.push('index')
    if (requests.length > 1) return route.fallback()
    return route.fulfill({ headers, json: { ...index, projects: [retired] } })
  })
  await page.route('**/api/v2/animation-*.bin', (route) => {
    const file = route.request().url().split('/').at(-1)!
    requests.push(file)
    if (file === retired.file) return route.fulfill({ headers, status: 404, body: '' })
    return route.fallback()
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Explorar ejemplos' }).click()
  await page.getByRole('button', { name: /Emisora anterior/ }).click()
  await expect(page.frameLocator('.stage iframe').locator('h1')).toHaveText('OndaCorta')
  const doc: StageDocument = await page.evaluate(() =>
    (window as any).stageControl.execute('get_document', { sources: true }),
  )
  expect(doc.components.station!.source).toContain('RADIO FM')
  expect(doc.scenes.reduce((sum, scene) => sum + scene.duration!, 0)).toBe(latest.duration)
  expect(requests).toEqual(['index', retired.file, 'index', latest.file])

  const menu = page.getByRole('button', { name: 'Proyecto', exact: true })
  await menu.click()
  await page.getByRole('button', { name: /Onda Corta/ }).click()
  await expect(menu).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(requests).toEqual(['index', retired.file, 'index', latest.file, latest.file])
})

test('canceling a catalog load rejects the command and stops the HTTP batch', async ({ page, request }) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v2/animation-*.bin', async (route) => {
    await gate
    await route.abort().catch(() => {})
  })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Control' }).click()
  await expect(page.getByText('Control externo activo')).toBeVisible()
  const title = page.locator('input.name')
  const original = await title.inputValue()
  const result = request.post('/control', {
    data: [
      { name: 'load_example', args: { name: 'animation' } },
      { name: 'update_document', args: { changes: { name: 'Wrong project' } } },
    ],
  })
  try {
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    const response = await result
    expect(response.status()).toBe(400)
    expect(await response.json()).toEqual([{ error: expect.any(String) }])
    await expect(title).toHaveValue(original)
  } finally {
    release()
  }
})

test('a dismissed catalog error never offers to reload an old example on a file error', async ({ page }) => {
  await page.goto('/#unknown-entry')
  const alert = page.getByRole('alert')
  await expect(alert.getByText('Reintentar')).toBeVisible()
  await page.getByLabel('Cerrar el aviso').click()
  await page.locator('input[type=file][accept*=json]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  })
  await expect(alert).toBeVisible()
  await expect(alert.getByText('Reintentar')).toHaveCount(0)
})

test('a draft reopens on its exact source revision without consulting the publisher', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const field = page.getByLabel('Código fuente')
  const edit = (await field.inputValue()).replace('RADIO FM', 'Unapplied edit')
  await field.fill(edit)
  const requests: string[] = []
  await page.route('**/stage-assets/**', (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.reload()
  await expect(field).toHaveValue(edit, { timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeEnabled()
  expect(requests).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('stage-engine:document'))).toBeNull()
})

test('retrying a failed switch protects code typed in the retained project', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  await page.route('**/api/v2/overlay-*.bin', (route) => route.abort(), { times: 1 })
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.getByRole('button', { name: /Tribuna Sur/ }).click()
  const retry = page.getByRole('button', { name: 'Reintentar' })
  await expect(retry).toBeVisible()
  const field = page.getByLabel('Código fuente')
  await field.fill('<template>Keep this draft</template>')
  let prompt = ''
  page.once('dialog', async (dialog) => {
    prompt = dialog.message()
    await dialog.dismiss()
  })
  await retry.click()
  expect(prompt).toContain('sin aplicar')
  await expect(field).toHaveValue('<template>Keep this draft</template>')
  page.once('dialog', (dialog) => dialog.accept())
  await retry.click()
  await expect(page.locator('input.name')).toHaveValue('Tribuna Sur')
})

test('optional tags combine with localized search and load only the selected example', async ({ page }) => {
  const index: Directory = JSON.parse(await readFile('.tmp/catalog/dist/api/v2/projects.json', 'utf8'))
  const item = index.projects.find(row => row.id === 'animation')!
  const tag = { id: 'topic-test', en: 'Broadcast', es: 'Emisión' }
  const projects = [
    { ...item, tags: [tag], dimensions: { width: 1920, height: 1080 } },
    { ...index.projects.find(row => row.id === 'music')!, tags: [null] },
  ]
  const downloads: string[] = []
  page.on('request', r => { if (r.url().endsWith('.bin')) downloads.push(r.url()) })
  await page.route('**/api/v2/projects.json', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { version: 2, projects, blocks: [] },
  }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Explorar ejemplos' }).click()
  const rows = page.locator('.examples button')
  await expect(rows).toHaveCount(2)
  await page.getByRole('searchbox').fill('emision')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('1920×1080')
  await page.getByRole('combobox', { name: 'Etiqueta' }).selectOption(tag.id)
  await page.getByRole('searchbox').fill('music')
  await expect(rows).toHaveCount(0)
  await page.getByRole('searchbox').clear()
  await expect(rows).toHaveCount(1)
  expect(downloads).toEqual([])
  await rows.press('Enter')
  await expect(page.frameLocator('.stage iframe').locator('h1')).toHaveText('OndaCorta')
  expect(downloads).toHaveLength(1)
})

test('Library and Project share discovery and open base rows while tours are pending', async ({ page }) => {
  const index = JSON.parse(await readFile('.tmp/catalog/dist/api/v2/projects.json', 'utf8'))
  const headers = { 'access-control-allow-origin': '*' }
  let bases = 0, tours = 0
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v2/projects.json', route => {
    bases++
    return route.fulfill({ headers, json: { ...index, tours: 'tours.json' } })
  })
  await page.route('**/api/v2/tours.json', async route => {
    tours++
    await pending
    await route.fulfill({ headers, json: { version: 2, projects: [] } })
  })
  try {
    await page.goto('/')
    await page.getByRole('tab', { name: 'Biblioteca' }).click()
    await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
    await expect(page.locator('.library .cards button').first()).toBeVisible()
    await page.locator('[data-project="animation"]').click()
    await expect(page.frameLocator('.stage iframe').locator('h1')).toHaveText('OndaCorta')
    expect([bases, tours]).toEqual([1, 1])
  } finally { release() }
})

import { expect, test, trackCompiler, type Page } from './catalog.ts'

// Hold a real request so slow loads are deterministic even on a cached build.
async function hold(page: Page, pattern: string, fail = false) {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route(pattern, async route => {
    await gate
    return fail ? route.abort() : route.continue()
  }, { times: 1 })
  return release
}

test('startup feedback offers a retry if the entry module fails', async ({ page }) => {
  const release = await hold(page, '**/assets/index-*.js', true)
  await page.goto('/', { waitUntil: 'commit' })
  await expect(page.locator('#boot')).toHaveText('Cargando Stage Engine…')
  release()
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  await expect(page.locator('#boot')).toHaveCount(0)
})

test('a failed project switch clears progress and keeps the previous project', async ({ page }) => {
  await page.goto('/#animation')
  const exportButton = page.getByRole('button', { name: 'Exportar HTML' })
  await expect(exportButton).toBeEnabled()
  const release = await hold(page, '**/api/v2/yoru-*.bin', true)
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.getByRole('button', { name: /Yoru/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Cargando proyecto…' })).toBeVisible()
  await expect(exportButton).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Proyecto', exact: true })).toBeDisabled()
  await expect(page.getByLabel('Nombre del proyecto')).toBeDisabled()
  await expect(page.locator('.side .panel')).toHaveAttribute('inert', '')
  // The tab strip is navigation, not a document edit.
  await page.getByRole('tab', { name: 'Diseño' }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Movimiento', selected: true })).toBeFocused()
  release()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByText('Cargando proyecto…')).toHaveCount(0)
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue(/Onda Corta/)
  await expect(page.getByLabel('Nombre del proyecto')).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Proyecto', exact: true })).toBeEnabled()
  await expect(page.locator('.side .panel')).not.toHaveAttribute('inert')
  await expect(exportButton).toBeEnabled()
})

test('a fatal compiler load error allows a second attempt without reloading', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  await page.route('**/worker-*.js', route => route.abort(), { times: 1 })
  const project = page.getByRole('button', { name: 'Proyecto', exact: true })
  const example = page.getByRole('button', { name: /Tribuna Sur/ })
  await project.click()
  await example.click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await project.click()
  await example.click()
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Tribuna Sur', { timeout: 15000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('compilation feedback is visible on mobile and clears on error', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 })
  await trackCompiler(page)
  await page.goto('/#animation')
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  await page.evaluate(() => (window as any).compilerWorker.dispatchEvent(new Event('error')))
  const release = await hold(page, '**/worker-*.js')
  await page.getByRole('button', { name: 'Editar', exact: true }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  await page.getByLabel('Código fuente').fill('<template><b></template>')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Compilando…' })).toBeVisible()
  release()
  await expect(page.getByText('Compilando…')).toHaveCount(0, { timeout: 15000 })
  await expect(page.getByRole('alert')).toContainText('station:')
  await expect(page.getByRole('alert')).toBeInViewport()
  await expect(page.getByLabel('Código fuente')).toBeVisible()
})

test('cancel during compilation leaves the previous project installed', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  const title = page.getByLabel('Nombre del proyecto')
  const original = await title.inputValue()
  const release = await hold(page, '**/worker-*.js')
  const compiling = page.waitForRequest('**/worker-*.js')
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.getByRole('button', { name: /Tribuna Sur/ }).click()
  await compiling
  const cancel = page.locator('.catalog-transfer button')
  await expect(page.locator('.catalog-transfer')).toContainText('Preparando proyecto…')
  await cancel.click()
  await expect(title).toBeEnabled({ timeout: 15000 })
  release()
  await expect(title).toHaveValue(original)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(cancel).toHaveCount(0)
})

test('a later file supersedes a stalled parse and malformed JSON keeps the last project', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  const upload = page.locator('input[accept*=json]')
  const open = (name: string) => upload.setInputFiles({
    name: name + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      version: 1, name, width: 500, height: 500, components: {},
      scenes: [{ id: 'main', start: 'load', layers: [] }],
    })),
  })
  const release = await hold(page, '**/project-worker-*.js')
  const requested = page.waitForRequest('**/project-worker-*.js')
  await open('Superseded')
  await requested
  await expect(page.locator('.catalog-transfer button')).toBeVisible()
  await open('Latest')
  const title = page.getByLabel('Nombre del proyecto')
  await expect(title).toHaveValue('Latest')
  release()
  await upload.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(title).toHaveValue('Latest')
  await expect(title).toBeEnabled()
})

test('cancel releases the project queue while a speculative compiler is still starting', async ({ page }) => {
  await trackCompiler(page)
  await page.goto('/#animation')
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled()
  await page.evaluate(() => (window as any).compilerWorker.dispatchEvent(new Event('error')))
  const release = await hold(page, '**/worker-*.js')
  const warming = page.waitForRequest('**/worker-*.js')
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const source = page.getByLabel('Código fuente')
  await source.fill((await source.inputValue()).replace('<h1', '<h1 data-warm="yes"'))
  await warming
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.getByRole('button', { name: /Tribuna Sur/ }).click()
  await expect(page.locator('.catalog-transfer')).toContainText('Preparando proyecto…')
  await expect(page.getByRole('status').filter({ hasText: 'Cargando proyecto…' })).toBeVisible()
  await page.locator('.catalog-transfer button').click()
  await expect(page.getByLabel('Nombre del proyecto')).toBeEnabled()
  await expect(source).toHaveValue(/data-warm/)
  release()
})

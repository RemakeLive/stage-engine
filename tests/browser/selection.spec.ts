import { expect, test } from '@playwright/test'

test('Yoru keeps the selected layer and its source together across panels', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/#yoru')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('seek', { time: 13500 })
  })
  const outline = page.locator('.outline .layers')
  const file = page.getByLabel('Archivo', { exact: true })
  const check = async (id: string, name: string, component: string) => {
    await expect(outline.locator('.chosen .pick')).toHaveAttribute('aria-label', id)
    await expect(page.locator('.names [aria-pressed=true]')).toHaveText(name)
    await expect(page.locator('.track.chosen .clip')).toHaveAttribute('data-bar', id)
    await expect(page.locator('.canvas .box.chosen span')).toHaveText(name)
    await expect(page.locator('.source-layer span')).toHaveText(name)
    await expect(file).toHaveValue(component)
    await expect(file.locator('option:checked')).toHaveText(component + '.vue')
    await expect(page.getByRole('button', { name: 'Renombrar componente' })).toBeEnabled()
  }
  await outline.getByRole('button', { name: 'petals', exact: true }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await check('petals', 'Cherry petals', 'Petals')
  await page.locator('[data-bar=poster]').click()
  await check('poster', 'Yoru · Title', 'Lettering')
  await file.selectOption('Yoru')
  await check('landscape', 'Lake & shrine', 'Yoru')
  await expect(page.getByLabel('Código fuente')).toHaveValue(/lanternTheatre/)
  await page.locator('.names').getByText('Cherry petals').click()
  await check('petals', 'Cherry petals', 'Petals')
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 16320 }))
  await expect(page.locator('.canvas .box.chosen')).toHaveCount(0)
  const stage = (await page.locator('.stage iframe').boundingBox())!
  await page.mouse.click(stage.x + stage.width * .55, stage.y + stage.height * .48)
  await check('landscape', 'Lake & shrine', 'Yoru')
})

test('renames stay local to their scene and shared components do not select arbitrary layers', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('select', { scene: 'tuner', layer: 'ink' })
    await execute('update_layer', { scene: 'program', layer: 'ink', changes: { id: 'paper' } })
  })
  await page.getByRole('tab', { name: 'Código' }).click()
  const file = page.getByLabel('Archivo', { exact: true })
  await expect(file).toHaveValue('sheet')
  const selected = page.locator('.outline .layer.chosen .pick')
  await expect(selected).toHaveAttribute('aria-label', 'ink')
  await file.selectOption('tuner')
  await expect(selected).toHaveAttribute('aria-label', 'tuner')
  await file.selectOption('sheet')
  await expect(selected).toHaveCount(0)
  await expect(page.locator('.source-layer')).toHaveCount(0)
  await page.locator('.names').getByText('Fondo rojo').click()
  await expect(selected).toHaveAttribute('aria-label', 'red')
  await expect(page.locator('.source-layer span')).toHaveText('Fondo rojo')
  await expect(file).toHaveValue('sheet')
})

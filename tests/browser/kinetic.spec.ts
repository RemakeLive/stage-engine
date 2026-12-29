import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('Rotor exposes editable tracks, keeps selection when folded and exports offline', async ({ page, context }, info) => {
  await page.goto('/#kinetic')
  await page.waitForFunction(() => 'stageControl' in window)
  const frame = page.frameLocator('iframe')
  const wheels = frame.locator('[data-motion=wheel]')
  await expect(wheels).toHaveCount(4)
  const controls = page.getByRole('button', { name: 'Controles de selección' })
  await controls.click()
  await expect(page.locator('.canvas .box.chosen')).toHaveCount(0)
  await controls.click()
  await expect(page.locator('.canvas .box.chosen')).toHaveCount(1)
  await page.getByRole('button', { name: 'Ocultar capas de la escena' }).click()
  await expect(page.locator('.outline .layers')).toHaveCount(0)
  await expect(page.locator('.lane')).toHaveCount(2)
  await page.locator('.diamond').nth(1).click()
  await expect(page.locator('.stop.current')).toHaveCount(1)
  await page.getByRole('button', { name: 'Mostrar capas de la escena' }).click()
  await expect(page.locator('.outline .layer.chosen')).toContainText('Drive gear')
  await page.evaluate(() => (window as any).stageControl.execute('update_layer', {
    scene: 'assembly', layer: 'drive', changes: { x: 611 },
  }))
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const file = info.outputPath('rotor-04.html')
  await (await download).saveAs(file)
  await page.goto('about:blank')
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await expect(wheels).toHaveCount(4)
  await page.evaluate(() => {
    const { stage } = window as any
    stage.pause()
    stage.seek(3600)
  })
  await expect(frame.locator('[data-layer=drive]')).toHaveCSS('left', '611px')
  await expect(frame.getByRole('alert')).toHaveCount(0)
})

test('the animation browser filters targets and reveals the matching track', async ({ page }) => {
  await page.goto('/#kinetic')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.locator('.animations summary').click()
  await page.getByRole('searchbox', { name: 'Buscar animaciones' }).fill('bearing · wheel')
  const matches = page.locator('.animations .pick')
  await expect(matches).toHaveCount(1)
  await matches.click()
  await expect(page.locator('.track.chosen .clip')).toHaveAttribute('data-bar', 'bearing')
  await expect(page.locator('.lane .diamond')).toHaveCount(2)
  await expect(page.getByRole('tab', { name: 'Movimiento' })).toHaveAttribute('aria-selected', 'true')
})

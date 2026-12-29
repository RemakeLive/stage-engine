import { expect, test } from '@playwright/test'

test('compact inspector selects keyframes, expands curves and scrubs a coordinate in one edit', async ({ page }) => {
  await page.goto('/#kinetic')
  await page.waitForFunction(() => 'stageControl' in window)
  const panel = page.locator('.panel.inspector')
  await expect(panel.locator('.stop:visible')).toHaveCount(2)
  await panel.getByRole('button', { name: 'Fotograma siguiente', exact: true }).click()
  await expect(panel.getByLabel('Posición de x 2', { exact: true })).toBeVisible()
  await expect(page.locator('.diamond').nth(1)).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: 'Ver todos los fotogramas' }).click()
  await expect(panel.locator('.stop:visible')).toHaveCount(8)
  await panel.locator('.easing summary').click()
  await panel.getByRole('button', { name: 'Curva linear', exact: true }).click()
  await expect(panel.getByLabel('Curva', { exact: true })).toHaveValue('linear')

  await page.getByRole('tab', { name: 'Diseño', exact: true }).click()
  const x = panel.getByLabel('X', { exact: true })
  const start = Number(await x.inputValue())
  const grip = (await panel.locator('.bounds .scrub').first().boundingBox())!
  await page.mouse.move(grip.x + 10, grip.y + 10)
  await page.mouse.down()
  await page.mouse.move(grip.x + 10, grip.y - 30, { steps: 4 })
  await page.mouse.up()
  await expect(x).toHaveValue(String(start + 10))
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(x).toHaveValue(String(start))
})

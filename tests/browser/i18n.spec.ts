import { expect, test } from '@playwright/test'

test.describe('editor locale', () => {
  test.use({ locale: 'es-PE' })

  test('switches shell language, preserves authored data and remembers the choice', async ({ page }) => {
    await page.goto('/#animation')
    await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled({ timeout: 30_000 })
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')

    const projectName = page.getByLabel('Nombre del proyecto')
    await expect(projectName).toHaveValue('Onda Corta')
    await projectName.fill('Proyecto de prueba')
    await projectName.blur()
    await expect(page.getByText('Guardado en este navegador')).toBeVisible({ timeout: 30_000 })

    await page.getByLabel('Idioma').selectOption('en')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByLabel('Language')).toHaveValue('en')
    await expect(page.getByLabel('Project name')).toHaveValue('Proyecto de prueba')
    // The active scene and its own layer can both be named "program" or "tuner".
    // Keep the scene scope after reload even when playback advances during the test.
    const scenes = page.getByLabel('Contents', { exact: true }).locator('.scene')
    await expect(scenes.getByRole('button', { name: 'name', exact: true })).toContainText('Nombre')
    await expect(scenes.getByRole('button', { name: 'program', exact: true })).toContainText('Programa')
    await expect(scenes.getByRole('button', { name: 'tuner', exact: true })).toContainText('Frecuencia')

    await expect(page.getByRole('button', { name: 'Export HTML' })).toBeEnabled()
    await page.getByRole('tab', { name: 'Library' }).click()
    await page.getByLabel('Search blocks').fill('Gift')
    await expect(page.getByRole('button', { name: 'Add Gift' })).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('Language')).toHaveValue('en')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('button', { name: 'Export HTML' })).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByLabel('Project name')).toHaveValue('Proyecto de prueba')
    await expect(scenes.getByRole('button', { name: 'program', exact: true })).toContainText('Programa')

    await page.getByLabel('Language').selectOption('es')
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.getByLabel('Idioma')).toHaveValue('es')
    await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Proyecto de prueba')
  })
})

test.describe('browser locale defaults', () => {
  test.use({ locale: 'en-US' })

  test('a fresh English browser opens in English', async ({ page }) => {
    await page.goto('/#animation')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByLabel('Language')).toHaveValue('en')
    await expect(page.getByRole('button', { name: 'Export HTML' })).toBeEnabled({ timeout: 30_000 })
  })
})

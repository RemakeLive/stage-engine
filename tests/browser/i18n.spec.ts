import { expect, test } from './catalog.ts'

test.describe('editor locale', () => {
  test.use({ locale: 'es-PE' })

  test('the exact clock retains the playhead while its label and decimal separator follow the locale', async ({ page }) => {
    await page.goto('/#animation')
    const transport = page.locator('.transport')
    await transport.getByRole('button', { name: 'Ir a un tiempo exacto' }).click()
    await transport.getByLabel('Cabezal (ms)').fill('4717')
    await transport.getByLabel('Cabezal (ms)').press('Enter')
    for (const [selector, code, name, time] of [
      ['Idioma', 'en', 'Go to exact time', '4.717 s'],
      ['Language', 'zh-CN', '跳转到指定时间', '4.717 s'],
      ['语言', 'hi', 'सटीक समय पर जाएँ', '4.717 s'],
      ['भाषा', 'es', 'Ir a un tiempo exacto', '4,717 s'],
    ] as const) {
      await page.getByLabel(selector).selectOption(code)
      const clock = transport.getByRole('button', { name: time + ' · ' + name, exact: true })
      await expect(clock).toHaveText(time)
      await expect(clock).toHaveAttribute('title', name)
    }
  })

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

for (const { browserLocale, code, selector, project, library, blockSearch, gift, addGift, size } of [
  {
    browserLocale: 'zh-Hans-CN', code: 'zh-CN', selector: '语言', project: '项目', library: '资源库',
    blockSearch: '搜索区块', gift: '礼物', addGift: '添加 礼物', size: { width: 1440, height: 900 },
  },
  {
    browserLocale: 'hi-IN', code: 'hi', selector: 'भाषा', project: 'प्रोजेक्ट', library: 'लाइब्रेरी',
    blockSearch: 'ब्लॉक खोजें', gift: 'उपहार', addGift: 'उपहार जोड़ें', size: { width: 360, height: 800 },
  },
]) {
  test.describe(browserLocale, () => {
    test.use({ locale: browserLocale, viewport: size })

    test('localizes the editor and catalog at the configured viewport', async ({ page }) => {
      await page.goto('/#animation')
      await expect(page.locator('html')).toHaveAttribute('lang', code)
      const language = page.getByLabel(selector, { exact: true })
      await expect(language).toHaveValue(code)
      await expect(language.locator('option')).toHaveText(['English', 'Español', '简体中文', 'हिन्दी'])
      const menu = page.getByRole('button', { name: project, exact: true })
      await expect(menu).toBeEnabled({ timeout: 30_000 })
      await menu.click()
      await expect(page.locator('#project-menu .examples button').first()).toBeVisible()
      const menuBox = (await page.locator('#project-menu').boundingBox())!
      expect(menuBox.x).toBeGreaterThanOrEqual(0)
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(size.width)
      await page.keyboard.press('Escape')
      if (size.width < 900) await page.locator('.places button').first().click()
      await page.getByRole('tab', { name: library, exact: true }).click()
      await page.getByLabel(blockSearch).fill(gift)
      await expect(page.getByRole('button', { name: addGift, exact: true })).toBeVisible()
      const headerFits = await page.locator('.top').evaluate(header => header.scrollWidth <= header.clientWidth)
      expect(headerFits).toBe(true)
      await language.selectOption('en')
      await page.reload()
      await expect(page.getByLabel('Language')).toHaveValue('en')
      await page.getByLabel('Language').selectOption(code)
      await expect(language).toHaveValue(code)
    })
  })
}

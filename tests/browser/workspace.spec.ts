import { expect, test } from '@playwright/test'

test('arrow keys follow the active tab and wrap within the inspector', async ({ page }) => {
  await page.goto('/#animation')
  const inspector = page.getByRole('tablist', { name: 'Panel' })
  const design = inspector.getByRole('tab', { name: 'Diseño' })
  await design.focus()
  for (const [key, name] of [['ArrowRight', 'Movimiento'], ['Home', 'Diseño'], ['ArrowLeft', 'Control'], ['ArrowRight', 'Diseño']] as const) {
    await page.keyboard.press(key)
    const selected = inspector.getByRole('tab', { name, selected: true })
    await expect(selected).toBeFocused()
    await expect(selected).toHaveAttribute('tabindex', '0')
    await expect(inspector.locator('[tabindex="0"]')).toHaveCount(1)
  }
})

test('Escape returns keyboard focus to Project from the menu and shortcuts dialog', async ({ page }) => {
  await page.goto('/#animation')
  const project = page.getByRole('button', { name: 'Proyecto', exact: true })
  await project.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Documento nuevo' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(project).toHaveAttribute('aria-expanded', 'false')
  await expect(project).toBeFocused()

  await page.keyboard.press('Enter')
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Atajos de teclado' })).toBeFocused()
  await page.keyboard.press('Enter')
  const shortcuts = page.getByRole('dialog', { name: 'Atajos de teclado' })
  await expect(shortcuts.getByRole('button', { name: 'Cerrar' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(shortcuts).toBeHidden()
  await expect(project).toBeFocused()
})

test.describe('phone workspace', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the canvas stays in view while selecting and positioning a layer', async ({ page }) => {
    await page.goto('/#animation')
    await page.getByRole('button', { name: 'Pausar' }).tap()
    const canvas = page.locator('.stage iframe')
    const areas = page.getByLabel('Zona visible')
    await areas.getByRole('button', { name: 'Contenido' }).tap()
    await expect(canvas).toBeInViewport({ ratio: 0.95 })
    const outline = page.getByRole('region', { name: 'Contenido' })
    await outline.getByRole('button', { name: 'name', exact: true }).tap()
    const dial = outline.getByRole('group', { name: 'Capas' }).getByRole('button', { name: 'dial', exact: true })
    await dial.tap()
    await expect(dial).toHaveAttribute('aria-pressed', 'true')
    await areas.getByRole('button', { name: 'Editar' }).tap()
    const x = page.getByRole('spinbutton', { name: 'X', exact: true })
    await x.scrollIntoViewIfNeeded()
    await expect(x).toBeInViewport()
    await expect(x).toHaveValue('962')
    await expect(canvas).toBeInViewport({ ratio: 0.95 })
  })
})

test('an expanded canvas can be restored after resizing from the desktop code editor', async ({ page }) => {
  await page.goto('/#animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.locator('.components summary').click()
  await page.getByRole('button', { name: 'dial.vue' }).click()
  const source = page.getByLabel('Código fuente')
  await source.fill('<template><h1>Draft</h1></template>')
  await page.getByRole('button', { name: 'Ampliar el lienzo' }).click()
  const restore = page.getByRole('button', { name: 'Restaurar el lienzo' })
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport)
    await expect(restore).toBeInViewport()
    await expect(page.locator('.stage iframe')).toBeInViewport({ ratio: 0.95 })
  }
  await restore.click()
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await expect(source).toHaveValue('<template><h1>Draft</h1></template>')
})

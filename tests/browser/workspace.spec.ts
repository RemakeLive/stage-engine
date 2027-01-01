import { expect, test, type Locator } from './catalog.ts'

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
  // Keyboard events do not auto-wait for the initial catalog transfer.
  await expect(project).toBeEnabled()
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

test('the short landscape phone layout keeps its side-by-side timeline without a drawer separator', async ({ page }) => {
  const portrait = { width: 390, height: 844 }
  await page.setViewportSize(portrait)
  await page.goto('/#animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  const divider = page.getByRole('separator', { name: 'Altura del panel inferior' })
  await expect(divider).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(divider).toHaveCount(0)
  await expect(page.locator('.stage iframe')).toBeInViewport()
  await expect(page.getByRole('tab', { name: 'Tiempo', exact: true })).toBeInViewport()
  await page.setViewportSize(portrait)
  await expect(divider).toBeVisible()
})

async function drag(divider: Locator, dx: number, dy: number, touch = false) {
  const rect = (await divider.boundingBox())!
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  const page = divider.page()
  if (touch) {
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    // Ease to a stop. Chromium treats an instantaneous swipe as a fling and
    // consumes the next tap to stop scrolling.
    for (const fraction of [.3, .6, .85, .95, 1]) {
      const touchPoints = [{ x: x + dx * fraction, y: y + dy * fraction }]
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await client.detach()
    return
  }
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
}
const width = (element: Locator) => element.evaluate(node => node.clientWidth)
const height = (element: Locator) => element.evaluate(node => node.clientHeight)

for (const locale of ['es-ES', 'en-US']) test.describe(locale, () => {
  const en = locale === 'en-US'
  test.use({ locale })
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    test(`panels resize during playback and remember each layout at ${viewport.width}×${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.goto('/#animation')
      const pause = page.getByRole('button', { name: en ? 'Pause' : 'Pausar' })
      await expect(pause).toBeVisible()
      const separator = (name: string) => page.getByRole('separator', { name })
      const rail = separator(en ? 'Content panel width' : 'Ancho del panel de contenido')
      const side = separator(en ? 'Inspector width' : 'Ancho del inspector')
      const drawer = separator(en ? 'Bottom panel height' : 'Altura del panel inferior')
      const left = page.locator('.left')
      const right = page.locator('.side')
      const bottom = page.locator('.bottom')
      const initial = { rail: await width(left), side: await width(right), drawer: await height(bottom) }
      const restored = async () => {
        await expect.poll(() => width(left)).toBe(initial.rail + 60)
        await expect.poll(() => width(right)).toBe(initial.side + 50)
        await expect.poll(() => height(bottom)).toBe(initial.drawer + 70)
        await expect(rail).toHaveAttribute('aria-valuenow', String(initial.rail + 60))
        await expect(page.locator('.timeline .names')).toHaveCSS('width', initial.rail + 60 + 'px')
      }
      await drag(rail, 60, 0)
      await drag(side, -50, 0)
      await drag(drawer, 0, -70)
      await restored()
      await pause.click()
      await page.getByRole('tab', { name: en ? 'Signals' : 'Señales' }).click()
      await drawer.press('ArrowUp')
      await expect.poll(() => height(bottom)).toBe(initial.drawer + 8)
      await page.getByRole('tab', { name: 'Audio', exact: true }).click()
      await expect.poll(() => height(bottom)).toBe(initial.drawer)
      await page.getByRole('tab', { name: en ? 'Time' : 'Tiempo', exact: true }).click()
      await page.getByRole('tab', { name: en ? 'Code' : 'Código' }).click()
      const code = await width(right)
      await separator(en ? 'Code editor width' : 'Ancho del editor de código').press('ArrowLeft')
      await expect.poll(() => width(right)).toBe(code + 8)
      await page.getByRole('tab', { name: en ? 'Design' : 'Diseño' }).click()
      await restored()
      await page.reload()
      await pause.click()
      await restored()
      await rail.dblclick()
      await drawer.press('Enter')
      await expect.poll(() => width(left)).toBe(initial.rail)
      await expect.poll(() => height(bottom)).toBe(initial.drawer)
      await side.press('End')
      await page.setViewportSize({ width: 905, height: 650 })
      await expect.poll(() => width(page.locator('main'))).toBeGreaterThanOrEqual(360)
      await expect(page.locator('.stage iframe')).toBeInViewport()
      await expect(page.locator('.transport .play')).toBeInViewport()
      await page.getByRole('button', { name: en ? 'Fit to view' : 'Ajustar al espacio' }).click()
      await expect(page.getByRole('button', { name: en ? 'Undo' : 'Deshacer', exact: true })).toBeDisabled()
    })
  }

  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    test('touch dragging follows the visible canvas and leaves room to edit', async ({ page }) => {
      await page.goto('/#animation')
      await page.getByRole('button', { name: en ? 'Pause' : 'Pausar' }).tap()
      const separator = page.getByRole('separator')
      await expect(separator).toHaveAccessibleName(en ? 'Bottom panel height' : 'Altura del panel inferior')
      const main = page.locator('main')
      const original = await height(main)
      await drag(separator, 0, -40, true)
      await expect.poll(() => height(main)).toBe(original - 40)
      await page.getByRole('button', { name: en ? 'Edit' : 'Editar', exact: true }).tap()
      await expect(separator).toHaveAccessibleName(en ? 'Canvas height' : 'Altura del lienzo')
      const preview = await height(main)
      await drag(separator, 0, 50, true)
      await expect.poll(() => height(main)).toBe(preview + 50)
      await page.setViewportSize({ width: 390, height: 610 })
      await expect(separator).toHaveCount(0)
      await expect(page.getByRole('tab', { name: en ? 'Design' : 'Diseño' })).toBeInViewport()
    })
  })
})

test('folding panels keeps the live Yoru scene, selection and unsaved draft', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/#yoru')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('select', { scene: 'main', layer: 'landscape' })
  })
  const stage = await page.locator('.stage iframe').elementHandle()
  await page.getByRole('tab', { name: 'Código' }).click()
  await expect(page.getByLabel('Archivo', { exact: true })).toHaveValue('Yoru')
  const source = page.getByLabel('Código fuente')
  const draft = '<template><p>Yoru draft</p></template>'
  await source.fill(draft)
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  const panels = ['panel de contenido', 'inspector', 'panel inferior']
  for (const name of panels) await page.getByRole('button', { name: 'Ocultar ' + name }).click()
  await expect(page.getByRole('separator')).toHaveCount(0)
  await expect(source).toBeHidden()
  for (const name of panels) await page.getByRole('button', { name: 'Mostrar ' + name }).click()
  await expect(source).toHaveValue(draft)
  await expect(page.locator('.source-layer span')).toHaveText('Lake & shrine')
  await expect(page.locator('.outline .layers .chosen .pick')).toHaveAttribute('aria-label', 'landscape')
  await expect(page.getByRole('button', { name: 'Deshacer', exact: true })).toBeDisabled()
  expect(await stage!.evaluate(node => node.isConnected)).toBe(true)
})

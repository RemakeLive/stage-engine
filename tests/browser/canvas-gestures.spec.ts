import { expect, test, type Page } from '@playwright/test'

const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function openProject(page: Page, x: number, y: number) {
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Box: { source: '<template><div style="background:red"></div></template>' } },
    scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'box', component: 'Box', x, y, width: 200, height: 100 }] }],
    sequence: { scenes: ['main'] },
  } })
  await command(page, 'pause')
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=box]')).toHaveCSS('left', `${x}px`)
}

async function points(page: Page) {
  const rect = (await page.locator('.stage iframe').boundingBox())!
  return (x: number, y: number) => [rect.x + x * rect.width / 800, rect.y + y * rect.height / 600] as const
}

const position = async (page: Page) => {
  const { scenes } = await command(page, 'get_document')
  const { x, y } = scenes[0].layers[0]
  return { x, y }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await openProject(page, 100, 105)
})

test('releasing a drag cannot edit another project with the same scene and layer IDs', async ({ page }) => {
  const point = await points(page)
  const measure = page.locator('.canvas .measure')
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.mouse.move(...point(270, 185))
  await expect(measure).toBeVisible()
  await openProject(page, 400, 250)
  await expect(measure).toHaveCount(0)
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 400, y: 250 })
  await command(page, 'undo')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('a drag queued behind cross-project undo cannot commit into the restored project', async ({ page }) => {
  await openProject(page, 400, 250)
  const point = await points(page)
  await page.mouse.move(...point(500, 300))
  await page.mouse.down()
  await page.mouse.move(...point(570, 330))
  await expect(page.locator('.canvas .measure')).toBeVisible()
  await page.evaluate(() => { void (window as any).stageControl.execute('undo') })
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 100, y: 105 })
  expect((await command(page, 'get_state')).canRedo).toBe(true)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('a second finger cannot move the layer and cancelling restores the preview without an edit', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const point = await points(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', fingers: [number, number, number][] = []) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map(([px, py, id]) => {
        const [x, y] = point(px, py)
        return { x, y, id }
      }) })
    const measure = page.locator('.canvas .measure')
    const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
    await touch('touchStart', [[200, 155, 1]])
    await touch('touchMove', [[240, 155, 1]])
    await expect(measure).toHaveText(/^1(39|40|41), 105/)
    const first = await measure.textContent()
    await touch('touchStart', [[240, 155, 1], [450, 255, 2]])
    await touch('touchMove', [[240, 155, 1], [500, 255, 2]])
    await expect(measure).toHaveText(first!)
    await touch('touchEnd')
    await expect(measure).toHaveCount(0)
    const moved = await position(page)
    expect(moved.x).toBeGreaterThanOrEqual(139)
    expect(moved.x).toBeLessThanOrEqual(141)

    await touch('touchStart', [[240, 155, 1]])
    await touch('touchMove', [[300, 215, 1]])
    await expect(measure).toBeVisible()
    await expect(layer).not.toHaveCSS('left', `${moved.x}px`)
    await touch('touchCancel')
    await expect(measure).toHaveCount(0)
    await expect(layer).toHaveCSS('left', `${moved.x}px`)
    expect(await position(page)).toEqual(moved)
    await command(page, 'undo')
    expect(await position(page)).toEqual({ x: 100, y: 105 })
  })
})

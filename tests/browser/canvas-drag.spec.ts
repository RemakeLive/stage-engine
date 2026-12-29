import { expect, test } from '@playwright/test'

test('paused root translation follows the rendered layer and a cancelled drag leaves no edit', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    const at = { scene: 'name', layer: 'title' }
    await execute('update_layer', { ...at, changes: {
      x: 250, y: 120, width: 500, height: 320, scale: .8, rotate: 15,
      motions: [{ duration: 2000, ease: 'linear', properties: { x: [0, 320], y: ['0%', '50%'] } }],
    } })
    await execute('seek', { time: 1000 })
    await execute('select', at)
  })
  const stage = page.locator('.stage')
  const root = stage.frameLocator('iframe').locator('[data-layer=title] .stage-root')
  const box = page.locator('.canvas .box.chosen')
  await expect(root).toHaveCSS('translate', '160px 25%')
  const actual = (await root.boundingBox())!
  const bounds = (await box.boundingBox())!
  expect(Math.abs(actual.x - bounds.x)).toBeLessThan(1)
  expect(Math.abs(actual.y - bounds.y)).toBeLessThan(1)
  const handle = (await box.locator('span').boundingBox())!
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await root.evaluate(() => {
    const placements: object[] = []
    Object.assign(window, { placements })
    window.addEventListener('message', ({ data }) => {
      if (data.kind === 'call' && data.method === 'place') placements.push(data.args[2])
    })
  })
  await page.mouse.move(x, y)
  await page.mouse.down()
  await stage.evaluate((target, { x, y }) => {
    // A high-rate device can deliver several samples before the next paint.
    for (let i = 1; i <= 120; i++) target.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1, buttons: 1, isPrimary: true, clientX: x + i, clientY: y + 20, altKey: true,
    }))
  }, { x, y })
  await expect.poll(async () => Math.round((await root.boundingBox())!.x - actual.x)).toBe(120)
  const placements = await root.evaluate(() => (window as any).placements)
  expect(placements).toHaveLength(2)
  expect(placements[0]).not.toHaveProperty('props')
  expect(placements[0]).not.toHaveProperty('motions')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(async () => (await root.boundingBox())!.x).toBe(actual.x)
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(stage.frameLocator('iframe').locator('[data-layer=title]')).toHaveCSS('left', '85px')
})

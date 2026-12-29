import { expect, test } from '@playwright/test'

test('property keyframes seek, retime one stop with undo and respect locked layers', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('update_motion', { scene: 'name', layer: 'title', index: 0, changes: {
      delay: 200, duration: 2000, spread: 0,
      properties: { x: [0, { value: 50, ease: 'linear' }, 100], opacity: [0.3, 1] },
    } })
  })
  const timeline = page.locator('.timeline')
  await timeline.getByRole('button', { name: 'Título' }).click()
  await timeline.locator('.branch').first().click()
  const lanes = timeline.locator('.lane')
  await expect(lanes).toHaveCount(2)
  const middle = lanes.first().locator('.diamond').nth(1)
  await middle.click()
  await expect(middle).toHaveAttribute('aria-pressed', 'true')
  const ruler = timeline.getByRole('slider', { name: 'Mover el cabezal' })
  await expect(ruler).toHaveValue('1200')
  const offset = page.getByLabel('Posición de x 2', { exact: true })
  await expect(offset).toHaveValue('')
  const retime = async () => {
    const box = (await middle.boundingBox())!
    const width = (await lanes.first().boundingBox())!.width
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + width * 500 / 3400, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()
  }
  await retime()
  await expect.poll(async () => Number(await offset.inputValue())).toBeCloseTo(.75, 2)
  await expect.poll(async () => Number(await ruler.inputValue())).toBeGreaterThan(1690)
  const properties = await page.evaluate(async () => {
    const doc = await (window as any).stageControl.execute('get_document')
    return doc.scenes[0].layers[1].motions[0].properties
  })
  expect(properties.x[1]).toMatchObject({ value: 50, ease: 'linear' })
  expect(properties.opacity).toEqual([.3, 1])
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(offset).toHaveValue('')
  await page.getByRole('button', { name: 'Bloquear title', exact: true }).click()
  await retime()
  await page.evaluate(() => (window as any).stageControl.execute('get_state'))
  await expect(offset).toHaveValue('')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a burst on the scene ruler commits its last time before the next command', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Pausar' }).click()
  const time = await page.getByRole('slider', { name: 'Mover el cabezal' }).evaluate(async (slider: HTMLInputElement) => {
    for (let i = 1; i <= 50; i++) {
      slider.valueAsNumber = 1000 + i
      slider.dispatchEvent(new Event('input'))
    }
    slider.dispatchEvent(new Event('change'))
    return (await (window as any).stageControl.execute('get_state')).state.time
  })
  expect(time).toBe(1050)
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import type { StageDocument } from '../../src/index.ts'

const title = { scene: 'name', layer: 'title' }
const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function readLayer(page: Page, { scene, layer } = title) {
  const doc: StageDocument = await command(page, 'get_document')
  return doc.scenes.find(row => row.id === scene)!.layers.find(row => row.id === layer)!
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.locator('.transport input').press('Home')
  await page.locator('[data-bar=title]').click()
  await command(page, 'get_state')
})

test('arrow bursts accumulate relative to the last committed position', async ({ page }) => {
  const start = (await readLayer(page)).x!
  // Dispatch the entire burst before the first edit can finish.
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  expect((await readLayer(page)).x).toBe(start + 10)
  await command(page, 'undo')
  expect((await readLayer(page)).x).toBe(start + 9)
  await command(page, 'redo')
  await page.keyboard.press('Shift+ArrowLeft')
  await page.evaluate(() => {
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown']) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
  })
  expect(await readLayer(page)).toMatchObject({ x: start, y: -1 })
  await command(page, 'undo')
  expect((await readLayer(page)).y).toBe(-2)
  await command(page, 'redo')
  expect((await readLayer(page)).y).toBe(-1)
})

test('adding an existing property preserves its data and focuses it without recording an edit', async ({ page }) => {
  const before = await readLayer(page)
  const field = page.getByLabel('Nombre de la propiedad', { exact: true })
  await field.fill(' lines ')
  await field.press('Enter')
  await expect(page.locator('[data-property=lines] textarea')).toBeFocused()
  await expect(page.getByRole('alert')).toContainText('Ya existe la propiedad lines')
  expect((await readLayer(page)).props).toEqual(before.props)
  expect((await command(page, 'get_state')).canUndo).toBe(false)

  const binding = { $from: 'rows', default: ['Initial'] }
  await command(page, 'update_layer', { ...title, changes: { props: { lines: binding } } })
  await field.fill('lines')
  await field.press('Enter')
  expect((await readLayer(page)).props!.lines).toEqual(binding)
  await command(page, 'undo')
  expect((await readLayer(page)).props).toEqual(before.props)

  const x = [{ value: 0, offset: 0, ease: 'inOutQuart' }, -960]
  await command(page, 'update_motion', { ...title, index: 2, changes: { properties: { x } } })
  await page.locator('.track.chosen .motion.exit').click()
  const property = page.getByLabel('Propiedad nueva', { exact: true })
  await property.fill('x')
  await page.getByRole('button', { name: 'Añadir propiedad', exact: true }).click()
  await expect(page.getByLabel('x 1', { exact: true })).toBeFocused()
  expect((await readLayer(page)).motions![2]!.properties.x).toEqual(x)
  await command(page, 'undo')
  expect((await readLayer(page)).motions).toEqual(before.motions)
  await page.locator('.track.chosen .motion.exit').click()
  await property.fill('opacity')
  await property.press('Enter')
  expect((await readLayer(page)).motions![2]!.properties).toMatchObject({ opacity: [0, 1], x: [0, -960] })
})

test('alignment uses the transformed bounding box on both axes at different zoom levels', async ({ page }) => {
  for (const rotate of [0, 37]) {
    if (rotate) await page.getByRole('button', { name: 'Alejar', exact: true }).click()
    await command(page, 'update_layer', { ...title, changes: { scale: 0.5, rotate } })
    const canvas = (await page.locator('.canvas').boundingBox())!
    const before = await readLayer(page)
    for (const [name, axis, at] of [
      ['Alinear a la izquierda', 'x', 0], ['Alinear a la derecha', 'x', 1], ['Centrar en horizontal', 'x', 0.5],
      ['Alinear arriba', 'y', 0], ['Alinear abajo', 'y', 1], ['Centrar en vertical', 'y', 0.5],
    ] as const) {
      await page.getByRole('button', { name, exact: true }).click()
      await command(page, 'get_state')
      const box = (await page.locator('.box.chosen').boundingBox())!
      const size = axis === 'x' ? 'width' : 'height'
      const error = box[axis] - canvas[axis] + (box[size] - canvas[size]) * at
      expect(Math.abs(error * 1920 / canvas.width), name).toBeLessThan(1)
      await command(page, 'undo')
      expect(await readLayer(page)).toEqual(before)
    }
  }
})

// Measure the actual drawn bar before release and after the command queue drains.
async function drag(page: Page, bar: Locator, ms: number, duration: number, handle = bar) {
  await handle.scrollIntoViewIfNeeded()
  const unit = duration / (await page.locator('.tracks').boundingBox())!.width
  const box = (await handle.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const before = (await bar.boundingBox())!
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + Math.round(ms / unit), y, { steps: 5 })
  const preview = (await bar.boundingBox())!
  await page.mouse.up()
  await command(page, 'get_state')
  const after = (await bar.boundingBox())!
  for (const key of ['width', 'x'] as const) expect(Math.abs(preview[key] - after[key]) * unit).toBeLessThan(1)
  return { duration: Math.round(after.width * unit), shift: Math.round((after.x - before.x) * unit) }
}

test('a resize edits total motion time, preserving spread and repeat count', async ({ page }) => {
  const motion = page.locator('.track.chosen .motion').nth(1)
  const handle = motion.locator('.edge.end')
  const lastBar = page.frameLocator('.stage iframe').locator('[data-layer=title] [data-motion=bar]').last()
  for (const repeat of [8, 2, 1]) {
    await command(page, 'update_motion', { ...title, index: 1, changes: { repeat, duration: 280 } })
    const resized = await drag(page, motion, 100, 3400, handle)
    expect(resized.duration).toBe(280 * repeat + 180 + 100)
    const duration = 280 + 100 / repeat
    expect((await readLayer(page)).motions![1]).toMatchObject({ repeat, duration, spread: 180 })
    // The last staggered bar is still moving halfway through its final iteration.
    await command(page, 'seek', { time: resized.duration - Math.round(duration / 2) })
    await expect(lastBar).toHaveCSS('scale', /^1 0\.[4-9]/)
    await command(page, 'seek', { time: resized.duration })
    await expect(lastBar).toHaveCSS('scale', repeat === 1 ? '1' : '1 0.3')
    expect((await drag(page, motion, -3000, 3400, handle)).duration).toBe(50 * repeat + 180)
  }
  await command(page, 'update_motion', { ...title, index: 1, changes: { repeat: 'infinite' } })
  await expect(handle).toHaveCount(0)
})

test('moving a clip through zero preserves its length, trimming still edits the endpoint', async ({ page }) => {
  await page.locator('.outline .scene .pick[aria-label=tuner]').click()
  const ink = { scene: 'tuner', layer: 'ink' }
  const clip = page.locator('[data-bar=ink]')
  expect(await drag(page, clip, -300, 4200)).toEqual({ duration: 1000, shift: 0 })
  expect((await command(page, 'get_state')).canUndo).toBe(false)
  await command(page, 'update_layer', { ...ink, changes: { start: 150, end: 1150 } })
  expect(await drag(page, clip, -300, 4200)).toEqual({ duration: 1000, shift: -150 })
  expect(await readLayer(page, ink)).toMatchObject({ start: 0, end: 1000 })
  await drag(page, clip, -100, 4200, clip.locator('.edge.end'))
  expect(await readLayer(page, ink)).toMatchObject({ start: 0, end: 900 })
  await drag(page, page.locator('[data-bar=red]'), 100, 4200)
  const red = await readLayer(page, { scene: 'tuner', layer: 'red' })
  expect(red.start).toBe(100)
  expect(red.end).toBeUndefined()
})

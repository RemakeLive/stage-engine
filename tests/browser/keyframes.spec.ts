import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from './catalog.ts'
import type { StageDocument } from '../../src/index.ts'

const title = { scene: 'name', layer: 'title' }
const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function stops(page: Page) {
  const doc: StageDocument = await command(page, 'get_document')
  return doc.scenes[0]!.layers.find(row => row.id === 'title')!.motions![0]!.properties.opacity!
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Pausar' }).click()
  await command(page, 'update_scene', { scene: 'name', changes: { duration: 5400 } })
  const motion = { duration: 5400, ease: 'linear', properties: { opacity: [0, 1] } }
  await command(page, 'update_layer', { ...title, changes: { motions: [motion] } })
  await command(page, 'seek', { scene: 'name', time: 2700 })
  await command(page, 'select', { ...title, motion: 0 })
  await expect(page.locator('.lane .diamond')).toHaveCount(2)
})

test('track insertion samples the playhead, supports keyboard operations and commits a drag once', async ({ page }) => {
  const points = page.locator('.lane .diamond')
  const add = page.locator('.lane .add-point')
  await add.press('Insert')
  await expect(points).toHaveCount(3)
  expect((await stops(page))[1]).toEqual({ value: .5, offset: .5 })
  await points.nth(1).press('Control+d')
  await expect(points).toHaveCount(4)
  await points.nth(2).press('Delete')
  await expect(points).toHaveCount(3)
  await points.nth(1).press('ArrowRight')
  const time = page.getByLabel('Tiempo (ms)', { exact: true })
  await expect(time).toHaveValue('2701')
  await time.fill('2000')
  await time.press('Enter')
  await expect(points.nth(1)).toHaveAccessibleName(/2000 ms/)
  const before = await stops(page)
  const box = (await points.nth(1).boundingBox())!
  await page.mouse.move(box.x + 8, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 90, box.y + 10, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => stops(page)).not.toEqual(before)
  await command(page, 'undo')
  expect(await stops(page)).toEqual(before)
  await page.getByRole('button', { name: 'Duplicar fotograma' }).click()
  await expect(points).toHaveCount(4)
  await page.getByRole('button', { name: 'Eliminar fotograma' }).click()
  await expect(points).toHaveCount(3)
  await add.click({ position: { x: 80, y: 10 } })
  await expect(points).toHaveCount(4)
})

test('a cut at 5400 ms keeps its final stop and each tangent drag is undoable', async ({ page }) => {
  await page.locator('.lane .diamond').last().click()
  const editor = page.locator('.keyframe-editor')
  await expect(editor.getByLabel('Tiempo (ms)')).toHaveValue('5400')
  await expect.poll(async () => (await command(page, 'get_state')).state.time).toBe(5399)
  await editor.getByLabel('Añadir en el cabezal').click()
  const value = editor.getByLabel('Valor del fotograma')
  await value.fill('.75')
  await value.press('Enter')
  await expect.poll(() => stops(page)).toEqual([{ offset: 0, value: 0 }, { offset: 1, value: .75 }])
  await editor.getByText('Bézier').click()
  await editor.getByLabel('Y1').fill('1.5')
  await editor.getByLabel('Y1').press('Enter')
  await expect(editor.locator('svg[aria-label]')).toHaveAttribute('aria-label', 'cubic-bezier(0.25, 1.5, 0.25, 1)')
  const before = await stops(page)
  const handle = editor.locator('.handle').last()
  await handle.hover()
  await page.mouse.down()
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + 25, box.y + 16, { steps: 10 })
  await page.mouse.up()
  await expect.poll(() => stops(page)).not.toEqual(before)
  await command(page, 'undo')
  expect(await stops(page)).toEqual(before)
  await editor.getByLabel('Cerrar').click()
  await expect(page.locator('.easing > .curve')).toBeVisible()
})

test('alternate iterations of an edited segment agree with preview and offline HTML in both directions', async ({ page }, info) => {
  await command(page, 'update_motion', { ...title, index: 0, changes: { duration: 1800, repeat: 3, alternate: true } })
  await page.locator('.lane .diamond').last().click()
  const editor = page.locator('.keyframe-editor')
  await editor.getByText('Bézier').click()
  const canvas = page.frameLocator('iframe').locator('[data-layer=title] .stage-root')
  const samples = new Map<number, number>()
  for (const time of [450, 2250, 4050, 3150, 1350]) {
    await command(page, 'seek', { time })
    const progress = [2250, 1350].includes(time) ? .75 : .25
    await expect(editor.locator('.sample')).toHaveAttribute('cx', String(12 + progress * 216))
    const displayValue = (await editor.locator('output').innerText()).split('·')[1]!
    const opacity = Number(displayValue.replace(',', '.'))
    await expect.poll(() => canvas.evaluate(el => +getComputedStyle(el).opacity)).toBeCloseTo(opacity, 3)
    samples.set(time, opacity)
  }
  expect(samples.get(450)).toEqual(samples.get(3150))
  expect(samples.get(1350)).toEqual(samples.get(2250))
  const download = page.waitForEvent('download')
  await page.getByLabel('Exportar HTML').click()
  const file = info.outputPath('points.html')
  await (await download).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(() => (window as any).stage.pause())
  for (const [time, opacity] of samples) {
    await page.evaluate(ms => (window as any).stage.seek(ms), time)
    await expect.poll(() => canvas.evaluate(el => +getComputedStyle(el).opacity)).toBeCloseTo(opacity, 3)
  }
})

test('moving a point snaps to the head and frames, while Escape cancels the edit', async ({ page }) => {
  const points = page.locator('.lane .diamond')
  await page.locator('.lane .add-point').press('Insert')
  await expect(points).toHaveCount(3)
  await command(page, 'seek', { time: 3750 })
  const track = (await page.locator('.lane').boundingBox())!
  const dragTo = async (ms: number) => {
    await points.nth(1).hover()
    await page.mouse.down()
    await page.mouse.move(track.x + track.width * ms / 5400, track.y + track.height / 2, { steps: 4 })
  }
  await dragTo(3760)
  await page.mouse.up()
  const time = page.getByLabel('Tiempo (ms)', { exact: true })
  await expect(time).toHaveValue('3750')
  await page.keyboard.down('Shift')
  await dragTo(2599)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(time).toHaveValue('2600')
  const before = await stops(page)
  await dragTo(1500)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await stops(page)).toEqual(before)
})

test('an infinite iteration at a scene cut samples 5399 ms instead of wrapping to the first stop', async ({ page }) => {
  await command(page, 'update_motion', { ...title, index: 0, changes: { repeat: 'infinite' } })
  await command(page, 'seek', { scene: 'name', time: 5399 })
  await page.locator('.lane .add-point').press('Insert')
  const time = page.getByLabel('Tiempo (ms)', { exact: true })
  await expect(time).toHaveValue('5399')
  const value = page.getByLabel('Valor del fotograma')
  await value.fill('0.75')
  await value.press('Enter')
  await expect.poll(() => stops(page)).toEqual([
    { offset: 0, value: 0 }, { offset: 5399 / 5400, value: .75 }, { offset: 1, value: 1 },
  ])
})

test('synchronous arrow bursts accumulate against committed stops and undo one step at a time', async ({ page }) => {
  const points = page.locator('.lane .diamond')
  await page.locator('.lane .add-point').press('Insert')
  await expect(points).toHaveCount(3)
  await points.nth(1).evaluate(point => {
    for (const delta of [1, 1, 1, 10, 10, -1, -10]) {
      point.dispatchEvent(new KeyboardEvent('keydown', {
        key: delta > 0 ? 'ArrowRight' : 'ArrowLeft', shiftKey: Math.abs(delta) === 10, bubbles: true,
      }))
    }
  })
  const position = async () => ((await stops(page))[1] as { offset: number }).offset * 5400
  expect(await position()).toBeCloseTo(2712, 6)
  await expect(page.getByLabel('Tiempo (ms)', { exact: true })).toHaveValue('2712')
  await command(page, 'undo')
  expect(await position()).toBeCloseTo(2722, 6)
  await command(page, 'redo')
  expect(await position()).toBeCloseTo(2712, 6)
})

test('tabbing through time, value and Bézier fields preserves every change queued before preview', async ({ page }) => {
  await page.locator('.lane .add-point').press('Insert')
  const editor = page.locator('.keyframe-editor')
  await editor.getByText('Bézier').click()
  await expect(editor.locator('input')).toHaveCount(6)
  // Dispatch in a single task so the first preview cannot finish between changes.
  await editor.evaluate(element => {
    const fields = element.querySelectorAll('input')
    for (const [i, value] of ['1350', '0.8', '0.15', '-0.4', '0.9', '1.4'].entries()) {
      fields[i]!.value = value
      fields[i]!.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  expect((await stops(page))[1]).toEqual({ offset: .25, value: .8, ease: 'cubic-bezier(0.15, -0.4, 0.9, 1.4)' })
  await command(page, 'undo')
  expect((await stops(page))[1]).toEqual({ offset: .25, value: .8, ease: 'cubic-bezier(0.15, -0.4, 0.9, 1)' })
})

test('an intervening undo or selection change invalidates queued inspector edits', async ({ page }) => {
  await page.locator('.lane .add-point').press('Insert')
  const editor = page.locator('.keyframe-editor')
  await editor.getByText('Bézier').click()
  await expect(editor.locator('input')).toHaveCount(6)
  for (const name of ['undo', 'select']) {
    await editor.evaluate((element, name) => {
      const field = element.querySelectorAll('input')[1]!
      void (window as any).stageControl.execute(name, name === 'select' ? { scene: 'name', layer: 'dial' } : {})
      field.value = '0.9'
      field.dispatchEvent(new Event('change', { bubbles: true }))
    }, name)
    expect((await stops(page))[1]).toEqual({ offset: .5, value: .5 })
  }
})

test('selecting another motion during insertion keeps its cursor clear and the playhead in place', async ({ page }) => {
  await command(page, 'add_motion', { ...title, motion: { duration: 1800, properties: { opacity: [1, 0] } } })
  // Queue both keyboard actions before the preview can acknowledge the insertion.
  await page.locator('.track.chosen').evaluate(track => {
    track.querySelector('.add-point')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Insert', bubbles: true, cancelable: true }))
    track.querySelectorAll('.motion')[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })
  expect((await stops(page))[1]).toEqual({ value: .5, offset: .5 })
  const { selection, state } = await command(page, 'get_state')
  expect(selection.motion).toBe(1)
  expect(state.time).toBe(2700)
  await expect(page.locator('.lane .diamond[aria-pressed=true]')).toHaveCount(0)
  await expect(page.locator('.keyframe-editor')).toHaveCount(0)
})

test('changing a curve or value does not override a later seek while the preview updates', async ({ page }) => {
  await page.locator('.lane .diamond').last().click()
  const editor = page.locator('.keyframe-editor')
  await editor.getByText('Bézier').evaluate(button => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return (window as any).stageControl.execute('seek', { time: 450 })
  })
  await expect(editor.locator('svg[aria-label]')).toHaveAttribute('aria-label', 'cubic-bezier(0.25, 0.1, 0.25, 1)')
  expect((await command(page, 'get_state')).state.time).toBe(450)
  const value = editor.getByLabel('Valor del fotograma')
  await value.fill('0.7')
  await value.press('Enter')
  expect((await stops(page))[1]).toMatchObject({ value: .7 })
  expect((await command(page, 'get_state')).state.time).toBe(450)
})

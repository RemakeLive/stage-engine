import { expect, test, type Page } from '@playwright/test'
import type { StageDocument } from '../../src/index.ts'

const clock = (page: Page) => page.getByLabel('Time in milliseconds', { exact: true })
const openMotion = (page: Page) => page.getByRole('button', { name: 'Editor de movimiento' }).click()
const cameraStops = (page: Page) => page.evaluate(async () => {
  const doc: StageDocument = await (window as any).stageControl.execute('get_document')
  const scene = doc.scenes.find(scene => scene.id === 'engine')!
  return scene.layers.find(layer => layer.id === 'camera')!.motions![0]!.properties.x
})

test('expanding the first track of a layer selected in Design saves keyboard retiming', async ({ page }) => {
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Standard workspace' }).first().click()
  await page.locator('.outline .layers').getByRole('button', { name: 'camera', exact: true }).click()
  await openMotion(page)
  const selection = () => page.evaluate(async () => (await (window as any).stageControl.execute('get_state')).selection)
  expect(await selection()).toMatchObject({ layer: 'camera', motion: null })
  await page.getByRole('button', { name: 'Keyframes for Scene panning' }).click()
  await page.locator('.sequence .lane').first().locator('.diamond').nth(1).press('ArrowRight')
  await expect(clock(page)).toHaveValue('4374')
  expect(await cameraStops(page)).toEqual([-3, { offset: .81, value: 4.81 }, 4.81])
  expect(await selection()).toMatchObject({ layer: 'camera', motion: 0 })
})

// The second case ends its first cycle exactly at the chapter boundary.
for (const [repeat, delay] of [[2, 200], ['infinite', 4400]] as const) {
  test('the inspector edits the last stop at the end of a cycle with repeat ' + repeat, async ({ page }) => {
    await page.goto('/#engine')
    await page.waitForFunction(() => 'stageControl' in window)
    await page.evaluate(({ repeat, delay }) => (window as any).stageControl.execute('update_motion', {
      scene: 'engine', layer: 'camera', index: 0,
      changes: { delay, duration: 1000, repeat, ease: 'linear', properties: { x: [0, 100] } },
    }), { repeat, delay })
    const inspector = page.locator('.motion-parameters')
    const button = (name: string) => inspector.getByRole('button', { name, exact: true })
    const x = inspector.getByLabel('x', { exact: true })
    await button('Show keyframes').click()
    await button('Go to end').click()
    await expect(x).toHaveValue('100')
    await expect(button('100%')).toHaveAttribute('aria-pressed', 'true')
    const camera = page.frameLocator('.stage iframe').locator('[data-motion=engine]')
    await expect.poll(() => camera.evaluate((el: HTMLElement) => parseFloat(el.style.translate))).toBeGreaterThan(99)
    await button('Go to start').click()
    await expect(x).toHaveValue('0')
    await button('100%').click()
    await expect(x).toHaveValue('100')
    await x.fill('125')
    await x.press('Enter')
    expect(await cameraStops(page)).toEqual([{ offset: 0, value: 0 }, { offset: 1, value: 125 }])
  })
}

test('the motion transport resumes a paused live scene and respects an explicit out-point', async ({ page }) => {
  await page.goto('/#overlay')
  await page.waitForFunction(() => 'stageControl' in window)
  const pause = page.getByRole('button', { name: 'Pausar', exact: true })
  const play = page.getByRole('button', { name: 'Reproducir', exact: true })
  await pause.click()
  await openMotion(page)
  await expect(page.locator('.groups [aria-current=true]')).toHaveText('En directo')
  const time = clock(page)
  await time.fill('15000')
  await time.press('Enter')
  await expect(time).toHaveValue('15000')
  await play.click()
  await expect.poll(async () => Number(await time.inputValue())).toBeGreaterThan(15000)
  await pause.click()
  await page.getByTitle('Mark out').click()
  await play.click()
  await expect.poll(async () => Number(await time.inputValue())).toBeLessThan(15000)
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import type { StageDocument } from '../../src/index.ts'

const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function openProject(page: Page, start: number, delay: number) {
  const document: StageDocument = {
    version: 1, width: 800, height: 600,
    components: { Box: { source: '<template><div style="background:red"></div></template>' } },
    scenes: [{ id: 'main', duration: 5000, layers: [{
      id: 'box', component: 'Box', start, end: start + 1500,
      motions: [{ at: 'start', delay, duration: 500, properties: { opacity: [0, 1] } }],
    }] }],
    sequence: { scenes: ['main'] },
  }
  await command(page, 'set_document', { document })
  await command(page, 'pause')
}

async function holdBar(page: Page, bar: Locator) {
  const box = (await bar.boundingBox())!
  const { width } = (await page.locator('.timeline .tracks').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + width / 10, y)
}

async function readLayer(page: Page) {
  const document: StageDocument = await command(page, 'get_document')
  return document.scenes[0]!.layers[0]!
}

test('opening a project with identical IDs invalidates a held clip drag', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await openProject(page, 500, 100)
  const clip = page.locator('[data-bar=box]')
  await expect(clip).toHaveAttribute('style', /left: 10%/)
  await holdBar(page, clip)
  await expect(clip).toHaveAttribute('style', /left: 20%/)

  await openProject(page, 2500, 100)
  await page.mouse.up()
  expect(await readLayer(page)).toMatchObject({ start: 2500, end: 4000 })
  expect((await command(page, 'get_state')).selection).toMatchObject({ layer: null, motion: null })
  await command(page, 'undo')
  expect(await readLayer(page)).toMatchObject({ start: 500, end: 2000 })
})

test('cross-project undo queued before release invalidates a motion drag', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await openProject(page, 500, 100)
  await openProject(page, 2500, 400)
  await page.locator('.timeline .names').getByRole('button', { name: 'box', exact: true }).click()
  const motion = page.locator('.track.chosen .motion')
  await expect(motion).toHaveAttribute('style', /left: 58%/)
  await holdBar(page, motion)
  await expect(motion).toHaveAttribute('style', /left: 68%/)
  await page.evaluate(() => {
    document.addEventListener('pointerup', () => {
      void (window as any).stageControl.execute('undo')
    }, { capture: true, once: true })
  })
  await page.mouse.up()
  expect((await readLayer(page)).motions?.[0]?.delay).toBe(100)
  expect((await command(page, 'get_state')).canRedo).toBe(true)
})

test('scrubbing keeps the final position ahead of the next command', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Pausar' }).click()
  const result = await page.getByLabel('Tiempo', { exact: true }).evaluate(async (slider: HTMLInputElement) => {
    for (let time = 10; time <= 500; time += 10) {
      slider.valueAsNumber = time
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }
    slider.dispatchEvent(new Event('change', { bubbles: true }))
    return (window as any).stageControl.execute('get_state')
  })
  expect(result.state.time).toBe(500)
})

test('the scene ruler seeks independently and tracks stay aligned on narrow screens', async ({ page }) => {
  await page.goto('/#animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  const transport = page.getByLabel('Tiempo', { exact: true })
  await transport.press('Home')
  const timeline = page.locator('.timeline')
  await timeline.getByRole('button', { name: 'Título' }).click()
  const ruler = timeline.getByRole('slider', { name: 'Mover el cabezal' })
  await ruler.press('Home')
  await ruler.press('ArrowRight')
  await expect(transport).toHaveValue('1')

  await transport.press('End')
  await expect(ruler).toHaveAttribute('aria-valuetext', 'Cerrada')
  await ruler.press('Home')
  await expect(transport).toHaveValue('0')

  const desktopCount = await timeline.locator('.seekable span').count()
  await page.setViewportSize({ width: 320, height: 680 })
  await expect.poll(() => timeline.locator('.seekable span').count()).toBeLessThan(desktopCount)
  await expect(timeline.locator('.names button')).toHaveCount(2)
  const aligned = await timeline.evaluate(element => {
    const labels = element.querySelectorAll('.names button')
    const rows = element.querySelectorAll('.track')
    return element.scrollWidth === element.clientWidth && [...rows].every((row, index) =>
      row.getBoundingClientRect().top === labels[index]!.getBoundingClientRect().top)
  })
  expect(aligned).toBe(true)
})

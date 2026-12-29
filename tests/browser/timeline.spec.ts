import { expect, test } from '@playwright/test'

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

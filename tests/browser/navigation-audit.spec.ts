import { expect, test } from '@playwright/test'

test('Enter and Space toggle Components without advancing the presentation', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('seek', { time: 0 })
  })
  const summary = page.locator('.components summary')
  const details = page.locator('details.components')
  const sceneIndex = async () => page.evaluate(async () => (await (window as any).stageControl.execute('get_state')).state.index)
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(details).toHaveAttribute('open')
  expect(await sceneIndex()).toBe(0)
  await page.keyboard.press('Space')
  await expect(details).not.toHaveAttribute('open')
  expect(await sceneIndex()).toBe(0)
  await summary.evaluate(element => element.blur())
  await page.keyboard.press('Enter')
  await expect.poll(sceneIndex).toBe(1)
})

test('restart returns to the first scene even when a mixed sequence is on a timed scene', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const snapshot = await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('set_document', {
      document: {
        version: 1, width: 640, height: 360, components: {},
        scenes: [{ id: 'intro', layers: [] }, { id: 'last', duration: 5000, layers: [] }],
        sequence: { scenes: ['intro', 'last'] },
      },
    })
    await execute('next')
    await execute('pause')
    await execute('select', { scene: 'last' })
    await execute('seek', { time: 2100 })
    return (await execute('get_state')).state
  })
  expect(snapshot).toMatchObject({ scene: 'last', time: 2100 })
  await page.getByRole('button', { name: 'Desde el principio' }).click()
  await expect.poll(() => page.evaluate(async () => (await (window as any).stageControl.execute('get_state')).state.scene)).toBe('intro')
})

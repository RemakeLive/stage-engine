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

test('editing during an exit keeps the current chapter and an independent signal instance', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const { before, after } = await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('set_document', { document: {
      version: 1, width: 640, height: 360,
      components: { Card: { source: '<script setup>defineProps(["text"])</script><template><b>{{ text }}</b></template>' } },
      scenes: [{ id: 'intro', duration: 12000, start: { signal: 'show-intro' }, overlap: 'queue', layers: [{
        id: 'card', component: 'Card', props: { text: { $from: 'text', default: 'Chapter intro' } },
        motions: [{ at: 'end', duration: 5000, properties: { opacity: [1, 0] } }],
      }] }, { id: 'main', duration: 12000, layers: [] }],
      sequence: { scenes: ['intro', 'main'] },
    } })
    await execute('set_rate', { rate: .01 })
    await execute('send_signal', { name: 'show-intro', data: { text: 'Live overlay' } })
    await execute('send_signal', { name: 'show-intro', data: { text: 'Queued overlay' } })
    const { state: before } = await execute('next')
    const { state: after } = await execute('update_document', { changes: { background: '#f0f0f0' } })
    return { before, after }
  })
  expect(before).toMatchObject({ scene: 'main', index: 1, playing: true, queued: 1 })
  expect(before.active.map((run: { scene: string }) => run.scene)).toEqual(['intro', 'intro', 'main'])
  expect(after).toMatchObject({ scene: 'main', index: 1, playing: true, queued: 1 })
  expect(after.time).toBeGreaterThanOrEqual(before.time)
  expect(after.time - before.time).toBeLessThan(10)
  await expect(page.frameLocator('.stage iframe').locator('[data-scene="intro"] b')).toHaveText('Live overlay')
})

test('editing a paused timed chapter retains both its elapsed time and revealed step', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const { before, after } = await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('set_document', { document: {
      version: 1, width: 640, height: 360,
      components: { Card: { source: '<template><b>Card</b></template>' } },
      scenes: [{ id: 'intro', duration: 1000, layers: [] }, { id: 'main', duration: 5000, layers: [{
        id: 'card', component: 'Card', motions: [{ at: 1, duration: 500, properties: { opacity: [0, 1] } }],
      }] }],
      sequence: { scenes: ['intro', 'main'] },
    } })
    await execute('pause')
    await execute('go_to', { scene: 'main', step: 1 })
    const { state: before } = await execute('seek', { time: 2100 })
    const { state: after } = await execute('update_document', { changes: { background: '#f0f0f0' } })
    return { before, after }
  })
  const position = { scene: 'main', index: 1, playing: false, time: 2100, step: 1 }
  expect(before).toMatchObject(position)
  expect(after).toMatchObject(position)
})

import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { synthesize } from '../../src/core/audio.ts'
import type { Layer, StageDocument } from '../../src/core/types.ts'

const main = { scene: 'main', layer: 'a' }
const layer = { id: 'a', component: 'card', x: 10, y: 20, width: 90, height: 60 }
const source = `<script setup>
import { ref } from 'vue'
import { onFrame, useLayer } from '@remakelive/stage-engine/component'
const count = ref(0)
const time = ref(0)
const layer = useLayer()
onFrame(next => { time.value = next })
</script>
<template><button @click="count++">{{ layer.data.label ?? 'Card' }}={{ count }} @ {{ time }}</button></template>`

function execute(page: Page, name: string, args: object = {}) {
  return page.evaluate(([command, values]) => (window as any).stageControl.execute(command, values), [name, args])
}

async function open(page: Page, scenes: StageDocument['scenes']) {
  await page.goto('/#animation')
  await page.waitForFunction(() => !!(window as any).stageControl)
  await execute(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, scenes, components: { card: { source } }, sequence: { scenes: ['main'] },
  } })
  return page.frameLocator('.stage iframe')
}

test('placement keeps the scene alive and restores geometry through seek, undo and redo', async ({ page }) => {
  const late = { id: 'late', component: 'card', start: 1000, x: 50 } satisfies Layer
  const frame = await open(page, [
    { id: 'main', duration: 6000, layers: [layer, { ...layer, id: 'b', x: 200 }, late] },
    { id: 'alert', start: { signal: 'notify' }, overlap: 'stack', layers: [layer] },
  ])
  await execute(page, 'pause')
  await execute(page, 'seek', { time: 250 })
  for (const label of ['Alpha', 'Beta']) await execute(page, 'send_signal', { name: 'notify', data: { label } })

  const active = frame.locator('[data-scene=main]')
  const lateView = active.locator('[data-layer=late]')
  const moving = active.locator('[data-layer=a]')
  const other = active.locator('[data-layer=b] button')
  const alert = frame.locator('[data-scene=alert] [data-layer=a]')
  const nodes = await Promise.all([moving.elementHandle(), other.elementHandle(), alert.first().elementHandle(), alert.last().elementHandle()])
  await other.evaluate((button: HTMLButtonElement) => button.click())
  await expect(other).toHaveText('Card=1 @ 250')
  await expect(lateView).toHaveCount(0)
  const { state } = await execute(page, 'get_state')

  const next = { x: -15, y: 42, width: 104, height: 51, scale: 1.25, rotate: 30, opacity: 0.5 }
  const moved = await execute(page, 'update_layer', { ...main, changes: next })
  expect(moved.state).toEqual(state)
  expect(moved.failures).toEqual([])
  await expect(moving).toHaveCSS('left', '-15px')
  await expect(moving).toHaveCSS('top', '42px')
  await expect(moving).toHaveCSS('width', '104px')
  await expect(moving).toHaveCSS('height', '51px')
  await expect(moving).toHaveCSS('opacity', '0.5')
  expect(await moving.evaluate(element => element.style.transform)).toBe('rotate(30deg) scale(1.25)')
  await execute(page, 'update_layer', { scene: 'alert', layer: 'a', changes: { x: 77 } })
  for (const index of [0, 1]) await expect(alert.nth(index)).toHaveCSS('left', '77px')
  await expect(alert.locator('button')).toHaveText(['Alpha=0 @ 0', 'Beta=0 @ 0'])

  const invisible = { scene: 'main', layer: 'late' }
  await execute(page, 'update_layer', { ...invisible, changes: { x: 91, width: 120 } })
  await execute(page, 'seek', { time: 1250 })
  await expect(lateView).toHaveCSS('left', '91px')
  await expect(lateView).toHaveCSS('width', '120px')
  await expect(other).toHaveText('Card=1 @ 1250')

  await execute(page, 'undo')
  await expect(lateView).toHaveCSS('left', '50px')
  await expect(lateView).toHaveCSS('width', '800px')
  await execute(page, 'seek', { time: 250 })
  await expect(lateView).toHaveCount(0)
  await execute(page, 'redo')
  await execute(page, 'seek', { time: 1250 })
  await expect(lateView).toHaveCSS('left', '91px')
  await expect(lateView).toHaveCSS('width', '120px')
  await expect(other).toHaveText('Card=1 @ 1250')
  expect(await Promise.all(nodes.map(node => node!.evaluate(el => el.isConnected)))).toEqual([true, true, true, true])

  const saved = await execute(page, 'get_document')
  expect(saved.scenes[0].layers).toMatchObject([next, { id: 'b' }, { id: 'late', x: 91, width: 120 }])
  const downloading = page.waitForEvent('download')
  await execute(page, 'export_html')
  const output = await readFile((await (await downloading).path())!, 'utf8')
  expect(output).toContain('"id":"late","component":"card","start":1000,"x":91,"width":120')

  // Geometry mixed with a structural edit still updates the component and layer order.
  await execute(page, 'update_layer', { ...main, index: 2, changes: { x: 39, name: 'Moved to front' } })
  await expect(moving).toHaveCSS('left', '39px')
  await expect(moving).toHaveCSS('z-index', '2')
  expect((await execute(page, 'get_document')).scenes[0].layers.at(-1)).toMatchObject({ id: 'a', name: 'Moved to front' })
})

test('position edits and keyboard nudges preserve the playing audio source', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) {
      // Keep this test on one playback time, with the real Web Audio sources still running.
      window.requestAnimationFrame = () => 1
      return
    }
    const activity = { starts: 0, stops: 0 }
    Object.assign(window, { activity })
    const { start, stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (...args) {
      activity.starts++
      return start.apply(this, args)
    }
    AudioBufferSourceNode.prototype.stop = function (...args) {
      activity.stops++
      return stop.apply(this, args)
    }
  })
  const frame = await open(page, [{
    id: 'main', duration: 6000, layers: [layer], audio: [{ id: 'music', src: synthesize(500, () => 0), loop: true }],
  }])
  const view = frame.locator('[data-layer=a]')
  const node = await view.elementHandle()
  await execute(page, 'select', main)
  await page.getByRole('button', { name: 'Activar audio' }).click()
  const activity = () => page.evaluate(() => (window as any).activity)
  await expect.poll(activity).toEqual({ starts: 1, stops: 0 })
  await execute(page, 'update_layer', { ...main, changes: { x: 23 } })
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  await execute(page, 'get_state')
  await expect(view).toHaveCSS('left', '24px')
  expect(await node!.evaluate(element => element.isConnected)).toBe(true)
  expect(await activity()).toEqual({ starts: 1, stops: 0 })
})

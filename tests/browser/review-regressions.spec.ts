import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import { exportHtml } from '../../src/export.ts'

test('an exported demo stops its timer on pagehide and resumes after a cache restore', async ({ page }, info) => {
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 300, height: 200,
    components: { card: { source: '<template><b>Demo</b></template>' } },
    scenes: [{ id: 'main', start: { signal: 'tick' }, duration: 5000, layers: [{ id: 'card', component: 'card' }] }],
  })
  const file = info.outputPath('demo.html')
  await writeFile(file, exportHtml(bundle, { samples: [{ signal: 'tick' }], sampleInterval: 1234 }))
  await page.addInitScript(() => {
    if (window !== window.top) return
    const scope = window as any
    const active = new Set<number>()
    scope.demoTimers = active
    const start = window.setInterval.bind(window)
    const stop = window.clearInterval.bind(window)
    window.setInterval = ((handler: TimerHandler, delay?: number, ...args: any[]) => {
      const id = start(handler, delay, ...args)
      if (delay === 1234) active.add(id)
      return id
    }) as typeof window.setInterval
    window.clearInterval = id => {
      active.delete(id as number)
      stop(id)
    }
  })
  await page.goto(`${pathToFileURL(file)}#demo`)
  await expect(page.frameLocator('iframe').getByText('Demo')).toBeVisible()

  const result = await page.evaluate(() => {
    const scope = window as any
    let signals = 0
    const signal = scope.stage.signal
    scope.stage.signal = (...args: unknown[]) => { signals++; return signal(...args) }
    const timers = () => scope.demoTimers.size as number
    const hide = (persisted: boolean) => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted }))
    const show = (persisted: boolean) => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }))
    return (async () => {
      const counts = [timers()]
      for (let i = 0; i < 2; i++) {
        hide(true)
        counts.push(timers())
        show(true)
        show(true)
        counts.push(timers())
      }
      await new Promise(resolve => setTimeout(resolve, 1500))
      const resumed = signals
      hide(false)
      counts.push(timers())
      show(false)
      counts.push(timers())
      await new Promise(resolve => setTimeout(resolve, 1500))
      return { counts, resumed, afterClose: signals - resumed }
    })()
  })
  expect(result.counts).toEqual([1, 0, 1, 0, 1, 0, 0])
  expect(result.resumed).toBe(1)
  expect(result.afterClose).toBe(0)
})

test('the studio retries failed previews and keeps healthy unchanged previews', async ({ page }) => {
  await page.goto('/#animation')
  await expect(page.frameLocator('.stage iframe').locator('[data-layer]').first()).toBeAttached({ timeout: 30_000 })
  const broken = `<script setup>
import { onFrame } from '@remakelive/stage-engine/component'
let reported = false
onFrame(() => {
  if (reported) return
  reported = true
  throw new Error('broken component')
})
</script><template><b>broken</b></template>`
  const healthy = '<template><b>healthy</b></template>'

  await page.evaluate(async source => {
    const control = (window as any).stageControl
    await control.execute('set_document', {
      document: {
        version: 1, width: 300, height: 200,
        components: { card: { source } },
        scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'card', component: 'card' }] }],
        sequence: { scenes: ['main'], loop: true },
      },
    })
    ;(window as any).loads = 0
    window.addEventListener('message', event => {
      if (event.data?.kind === 'loaded') (window as any).loads++
    })
  }, broken)
  await expect(page.getByRole('alert')).toContainText('broken component')

  const retried = await page.evaluate(source => (window as any).stageControl.execute('set_component', { id: 'card', source }), broken)
  expect(retried.failures).toEqual(['card: broken component'])
  expect(await page.evaluate(() => (window as any).loads)).toBe(1)
  await expect(page.getByRole('alert')).toContainText('broken component')

  await page.evaluate(source => (window as any).stageControl.execute('set_component', { id: 'card', source }), healthy)
  await expect(page.frameLocator('.stage iframe').getByText('healthy')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  const unchanged = await page.evaluate(source => (window as any).stageControl.execute('set_component', { id: 'card', source }), healthy)
  expect(unchanged.failures).toEqual([])
  expect(await page.evaluate(() => (window as any).loads)).toBe(2)
})

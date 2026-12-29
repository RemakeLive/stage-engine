import { expect, test, type Page } from '@playwright/test'
import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import type { StageBundle } from '../../src/core/types.ts'
import type { mountStage } from '../../src/player/stage.ts'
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
  await page.waitForFunction(() => !!(window as any).stageControl?.execute)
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

async function installDirectPlayer(page: Page) {
  const { outputFiles } = await build({
    entryPoints: ['src/player/stage.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  await page.setContent('<div id="stage" style="width:300px;height:200px"></div>')
  await page.addScriptTag({ content: outputFiles[0]!.text })
}

test('re-evaluates a failed module when unchanged artifacts are reused', async ({ page }) => {
  const source = `<script setup>import { value } from 'broken'</script><template><b>{{ value }}</b></template>`
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 300, height: 200,
    components: { card: { source } },
    scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'card', component: 'card' }] }],
    sequence: { scenes: ['main'] },
  }, { modules: { broken: 'throw new Error("broken module")' } })
  await installDirectPlayer(page)
  const messages = await page.evaluate(async (value: unknown) => {
    const scope = globalThis as any
    const errors: string[] = []
    const player = scope.engine.mountStage(document.querySelector('#stage'), value)
    player.on('error', (event: { message: string }) => { errors.push(event.message) })
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const first = [...errors]
    errors.length = 0
    await player.load(value)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    player.dispose()
    return { first, second: [...errors] }
  }, bundle as any)
  expect(messages.first).toEqual(['broken module'])
  expect(messages.second).toEqual(['broken module'])
})

test('direct loads notice in-place artifact edits and reuse unchanged modules', async ({ page }) => {
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 300, height: 200, styles: 'b { font-size: 18px }',
    components: {
      card: { source: `<script setup>import { label } from 'labels'</script><template><b>Card: {{ label }}</b></template>` },
      late: { source: '<template><i>Original</i></template>' },
    },
    scenes: [{ id: 'main', duration: 5000, layers: [
      { id: 'card', component: 'card' },
      { id: 'late', component: 'late', start: 2000 },
    ] }],
    sequence: { scenes: ['main'] },
  }, { modules: { labels: 'globalThis.runs++; export const label = "first"' } })
  await installDirectPlayer(page)
  const states = await page.evaluate(async (input: unknown) => {
    const value = input as StageBundle
    const scope = globalThis as any
    scope.runs = 0
    const player = scope.engine.mountStage(document.querySelector('#stage'), value, { autoplay: false })
    const element = (id: string, tag: string) => document.querySelector(`[data-layer="${id}"]`)!.shadowRoot!.querySelector(tag)!
    const results: [string | null, string, string, boolean][] = []
    const reload = async () => {
      await player.load(value)
      const card = element('card', 'b')
      const style = getComputedStyle(card)
      results.push([card.textContent, style.fontSize, style.color, card.hasAttribute('data-v-new')])
    }
    // Each load changes one field so an unrelated cache miss cannot mask a stale value.
    value.document.styles = 'b { font-size: 24px }'
    await reload()
    const runsAfterStyles = scope.runs
    value.components.card!.css = 'b { color: red }'
    await reload()
    value.components.card!.code = value.components.card!.code.replace('Card:', 'Edited:')
    await reload()
    value.modules.labels = value.modules.labels!.replace('first', 'second')
    await reload()
    value.components.card!.scopeId = 'data-v-new'
    await reload()
    const runsBeforeClone = scope.runs
    await player.load(structuredClone(value))
    // A reused resolver must not read later edits from the old caller-owned object.
    value.components.late!.code = value.components.late!.code.replace('Original', 'Changed')
    player.seek(2200)
    const late = element('late', 'i').textContent
    player.dispose()
    return { results, runsAfterStyles, runsBeforeClone, runsAfterClone: scope.runs, late }
  }, bundle as unknown)
  expect(states.results).toEqual([
    ['Card: first', '24px', 'rgb(255, 255, 255)', false],
    ['Card: first', '24px', 'rgb(255, 0, 0)', false],
    ['Edited: first', '24px', 'rgb(255, 0, 0)', false],
    ['Edited: second', '24px', 'rgb(255, 0, 0)', false],
    ['Edited: second', '24px', 'rgb(255, 0, 0)', true],
  ])
  expect(states.runsAfterStyles).toBe(1)
  expect(states.runsAfterClone).toBe(states.runsBeforeClone)
  expect(states.late).toBe('Original')
})

test('direct loads refresh control defaults and constraints while reusing modules', async ({ page }) => {
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 300, height: 200,
    components: { card: {
      source: `<script setup>import { label } from 'labels'; defineProps(['size'])</script>
        <template><b>{{ label }}:{{ size }}</b></template>`,
      controls: { size: { type: 'number', default: 1, max: 10 } },
    } },
    scenes: [{ id: 'main', start: 'load', layers: [{ id: 'card', component: 'card' }] }],
  }, { modules: { labels: 'globalThis.runs++; export const label = "size"' } })
  await installDirectPlayer(page)
  const samples = await page.evaluate(async (input: unknown) => {
    const value = input as StageBundle
    const scope = window as unknown as { runs: number; engine: { mountStage: typeof mountStage } }
    scope.runs = 0
    const player = scope.engine.mountStage(document.body, value, { autoplay: false })
    const read = () => document.querySelector('[data-layer]')!.shadowRoot!.querySelector('b')!.textContent
    const initial = read()
    value.components.card!.controls = { size: { type: 'number', default: 2, max: 5 } }
    await player.load(value)
    const reloaded = read()
    await player.setProps('main', 'card', { size: 8 })
    const constrained = read()
    delete value.components.card!.controls
    await player.load(value)
    const removed = read()
    player.dispose()
    return { initial, reloaded, constrained, removed, runs: scope.runs }
  }, bundle as unknown)
  expect(samples).toEqual({ initial: 'size:1', reloaded: 'size:2', constrained: 'size:2', removed: 'size:', runs: 1 })
})

test('live props hold new and restarted CSS animations at the paused layer time', async ({ page }) => {
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 300, height: 200,
    components: { card: {
      source: `<script setup>defineProps(['visible', 'reverse'])</script>
        <template><b v-if="visible" :class="{ reverse }">Card</b></template>
        <style>
          b { animation: fade 2s linear both }
          b.reverse { animation-name: dim }
          @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
          @keyframes dim { from { opacity: 1 } to { opacity: 0 } }
        </style>`,
      controls: { visible: { type: 'boolean', default: false }, reverse: { type: 'boolean', default: false } },
    } },
    scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'card', component: 'card', start: 300 }] }],
    sequence: { scenes: ['main'] },
  })
  await installDirectPlayer(page)
  const samples = await page.evaluate(async (input: unknown) => {
    const { engine } = window as unknown as { engine: { mountStage: typeof mountStage } }
    const player = engine.mountStage(document.body, input as StageBundle, { autoplay: false, rate: 2 })
    player.seek(800)
    const read = () => {
      const el = document.querySelector('[data-layer]')!.shadowRoot!.querySelector('b')!
      const animation = el.getAnimations()[0]!
      return [animation.playState, animation.currentTime, animation.playbackRate, getComputedStyle(el).opacity]
    }
    await player.setProps('main', 'card', { visible: true }, true)
    const inserted = read()
    await player.setProps('main', 'card', { visible: true, reverse: true })
    const restarted = read()
    player.dispose()
    return [inserted, restarted]
  }, bundle as unknown)
  expect(samples).toEqual([['paused', 500, 2, '0.25'], ['paused', 500, 2, '0.75']])
})

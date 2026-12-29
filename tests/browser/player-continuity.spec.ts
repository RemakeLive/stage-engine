import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import { synthesize } from '../../src/core/audio.ts'
import type { Scene } from '../../src/core/types.ts'
import { exportHtml, type ExportOptions } from '../../src/export.ts'
import type { PlacementPlayer, StagePlayer } from '../../src/player/types.ts'

const card = { id: 'card', component: 'card' }
const clock = `<script setup>
import { useLayer } from '@remakelive/stage-engine/component'
const layer = useLayer()
</script>`

async function openStage(page: Page, info: TestInfo, scene: Partial<Scene>, source = '<template><b>Card</b></template>',
  options: ExportOptions = { autoplay: false }, others: Scene[] = []) {
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, width: 400, height: 200, components: { card: { source } },
    scenes: [{ id: 'main', duration: 2000, layers: [card], ...scene }, ...others],
    sequence: { scenes: ['main'] },
  })
  const file = info.outputPath('player.html')
  await writeFile(file, exportHtml(bundle, options))
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => !!(window as any).stage)
  return page.frameLocator('iframe').locator('[data-scene="main"]')
}

test('only the latest load can publish events or settle its promise', async ({ page }, info) => {
  await openStage(page, info, { duration: 1200 })
  const result = await page.evaluate(async () => {
    const stage: StagePlayer = (window as any).stage
    const scenes = new Set<string | null>()
    stage.on('state', ({ scene }) => scenes.add(scene))
    const bundle = (id: string) => {
      const next = structuredClone(stageExport.bundle)
      next.document.scenes[0]!.id = id
      next.document.sequence = { scenes: [id] }
      return next
    }
    const load = (id: string) => stage.load(bundle(id)).catch(error => error.message)
    const first = load('first')
    await stage.load(bundle('second'), [{ method: 'seek', args: [890] }])
    const { scene, time } = stage.state
    const invalid = await Promise.all([
      load('discarded'),
      stage.load(bundle('invalid'), [{ method: 'setRate', args: [0] }]).catch(error => error.message),
    ])
    const triple = await Promise.all([load('a'), load('b'), load('c')])
    const pending = load('closed')
    stage.dispose()
    return { first: await first, scene, time, invalid, triple, scenes: [...scenes], closed: await pending }
  })
  const replaced = 'Replaced by another document'
  expect(result).toEqual({
    first: replaced, scene: 'second', time: 890, invalid: [replaced, 'The rate must be greater than 0'],
    triple: [replaced, replaced, undefined], scenes: ['second', 'c'], closed: 'The player was closed',
  })
})

test('placements are acknowledged independently and cleared on load', async ({ page }, info) => {
  const main = await openStage(page, info, { layers: [{ ...card, x: 10 }, { ...card, id: 'second' }] })
  const result = await page.evaluate(async () => {
    const stage: PlacementPlayer = (window as any).stage
    const { bundle } = stageExport
    const interrupted = stage.setPlacement('main', 'card', { x: 35 }).catch(error => error.message)
    await stage.load(bundle)
    const updated = await Promise.all([
      stage.setPlacement('main', 'card', { x: 45 }),
      stage.setPlacement('main', 'second', { x: 55 }),
      stage.setPlacement('main', 'missing', { x: 65 }).catch(error => error.message),
    ])
    return { interrupted: await interrupted, updated, original: bundle.document.scenes[0]!.layers[0]!.x }
  })
  expect(result).toEqual({
    interrupted: 'Replaced by another document',
    updated: [undefined, undefined, 'There is no layer "missing" in scene "main"'],
    original: 10,
  })
  await expect(main.locator('[data-layer=card]')).toHaveCSS('left', '45px')
  await expect(main.locator('[data-layer=second]')).toHaveCSS('left', '55px')
  await page.evaluate(() => (window as any).stage.load(stageExport.bundle))
  await expect(main.locator('[data-layer=card]')).toHaveCSS('left', '10px')
  await expect(main.locator('[data-layer=second]')).toHaveCSS('left', '0px')
  const disconnected = await page.evaluate(async () => {
    const stage: PlacementPlayer = (window as any).stage
    stage.element.remove()
    const result = await stage.setPlacement('main', 'card', { x: 20 }).catch(error => error.message)
    stage.dispose()
    return result
  })
  expect(disconnected).toBe('The player iframe is disconnected')
})

test('paused captures pose inserted Vue targets on the first seek and reuse stable groups', async ({ page }, info) => {
  const main = await openStage(page, info, {
    layers: [{ ...card, motions: [{ target: 'word', duration: 2000, ease: 'linear', properties: { opacity: [0, 1], x: [0, 200] } }] }],
  }, `${clock}<template><b v-if="layer.time >= 500" data-motion="word">Word</b><i>{{layer.time}}</i></template>`)
  const seek = async (time: number) => {
    await page.evaluate(t => new Promise<void>(resolve => {
      const stage: StagePlayer = (window as any).stage
      const off = stage.on('state', () => { off(); resolve() })
      stage.seek(t)
    }), time)
    await expect(main.locator('i')).toHaveText(String(time))
  }
  const word = main.locator('b')
  await seek(1000)
  await expect(word).toHaveCSS('opacity', '0.5')
  await expect(word).toHaveCSS('translate', '100px')
  const captured = await page.screenshot()
  await seek(1000)
  expect((await page.screenshot()).equals(captured)).toBe(true)
  const root = main.locator('.stage-root')
  await root.evaluate(el => {
    const query = el.querySelectorAll.bind(el)
    Object.defineProperty(el, 'querySelectorAll', { value(selector: string) {
      if (selector === '[data-motion]') el.setAttribute('data-scanned', '')
      return query(selector)
    } })
  })
  await seek(1250)
  await seek(1000)
  await expect(root).not.toHaveAttribute('data-scanned')
  expect((await page.screenshot()).equals(captured)).toBe(true)
  await seek(0)
  await expect(word).toHaveCount(0)
  await seek(1000)
  await expect(word).toHaveCSS('opacity', '0.5')
  expect((await page.screenshot()).equals(captured)).toBe(true)
})

test('CSS follows scene loops, including skipped cycles, without resetting other scenes', async ({ page }, info) => {
  // Advance only the player clock. The browser still owns the CSS animation and its computed style.
  await page.addInitScript(() => {
    if (window === window.top) return
    let frame: FrameRequestCallback
    window.requestAnimationFrame = callback => { frame = callback; return 1 }
    Object.assign(window, { tick: (now: number) => frame(now) })
  })
  const main = await openStage(page, info, { duration: 500, loop: true }, `${clock}
    <template><b>Alpha</b><i>{{layer.time}}</i></template>
    <style>b { animation: fade 500ms linear both } @keyframes fade { from { opacity: 0 } to { opacity: 1 } }</style>`,
  { autoplay: true }, [{ id: 'other', duration: null, start: 'load', layers: [card] }])
  const samples = await main.locator('b').evaluate(el => {
    const animation = el.getAnimations()[0]!
    const other = document.querySelector('[data-scene="other"] [data-layer]')!.shadowRoot!.querySelector('b')!.getAnimations()[0]!
    const tick = (window as any).tick
    tick(0)
    other.currentTime = 300
    return [630, 1130, 2130].map(now => {
      animation.finish()
      tick(now)
      return { opacity: Number(getComputedStyle(el).opacity), time: Number(animation.currentTime), other: Number(other.currentTime) }
    })
  })
  for (const sample of samples) {
    expect(sample.opacity).toBeCloseTo(.26)
    expect(sample.time).toBeCloseTo(130)
    expect(sample.other).toBeCloseTo(300)
  }
  await page.evaluate(() => (window as any).stage.setRate(2))
  await page.waitForFunction(() => (window as any).stage.state.rate === 2)
  const time = await main.locator('b').evaluate(el => {
    const tick = (window as any).tick
    tick(2400)
    return Number(el.getAnimations()[0]!.currentTime)
  })
  expect(time).toBeCloseTo(170)
  await page.evaluate(() => (window as any).stage.pause())
  await page.waitForFunction(() => !(window as any).stage.state.playing)
  await expect(main.locator('b')).toHaveCSS('opacity', '0.34')
})

test('audio retries HTTP and decode failures explicitly and keeps successful buffers', async ({ page }, info) => {
  const origin = 'https://audio.example.org'
  const src = origin + '/test.wav'
  const wav = Buffer.from(synthesize(500, () => 0).split(',')[1]!, 'base64')
  let requests = 0
  await page.route(src, route => {
    requests++
    const headers = { 'Access-Control-Allow-Origin': '*' }
    if (requests === 1) return route.fulfill({ headers, status: 503 })
    return route.fulfill({ headers, contentType: 'audio/wav', body: requests === 2 ? 'broken' : wav })
  })
  await openStage(page, info, { duration: 6000, audio: [{ id: 'sound', src, loop: true }] }, undefined, { audioOrigins: [origin] })
  await page.evaluate(() => {
    const stage: StagePlayer = (window as any).stage
    const errors: string[] = []
    const scope = Object.assign(window, { errors, starts: 0 })
    stage.on('error', error => errors.push(error.message))
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      scope.starts++
      start.apply(this, args)
    }
  })
  await page.getByRole('button', { name: 'Activar audio' }).click()
  await page.waitForFunction(() => (window as any).errors.length > 0)
  const later = () => page.evaluate(async () => {
    const stage: StagePlayer = (window as any).stage
    const end = stage.state.time + 100
    await new Promise<void>(resolve => {
      const off = stage.on('state', state => { if (state.time >= end) { off(); resolve() } })
    })
  })
  await later()
  expect(requests).toBe(1)
  await page.evaluate(() => (window as any).stage.load(stageExport.bundle))
  await page.waitForFunction(() => (window as any).errors.length === 2)
  await later()
  expect(requests).toBe(2)
  const starts = () => page.evaluate(() => (window as any).starts)
  expect(await starts()).toBe(0)
  await page.evaluate(() => (window as any).stage.enableAudio())
  await expect.poll(starts).toBeGreaterThan(0)
  const before = await starts()
  await page.evaluate(() => (window as any).stage.load(stageExport.bundle))
  await expect.poll(starts).toBeGreaterThan(before)
  expect(requests).toBe(3)
})

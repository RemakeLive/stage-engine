import { expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { importTikTools } from '../../src/adapters/tiktools.ts'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import type { SceneInput, StageBundle } from '../../src/core/types.ts'
import type { mountStage } from '../../src/player/stage.ts'
import type { createPlayer } from '../../src/player/isolated.ts'

test('the isolated player forwards its current inputs before resolving load, even when empty', async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ['src/player/isolated.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine' })
  await page.addScriptTag({ content: outputFiles[0]!.text })
  const snapshots = await page.evaluate(async () => {
    const { engine } = window as unknown as { engine: { createPlayer: typeof createPlayer } }
    const bundle: StageBundle = {
      version: 1, components: {}, modules: {},
      document: { version: 1, width: 300, height: 200, scenes: [{ id: 'alert', layers: [] }] },
    }
    const player = await engine.createPlayer(document.body, bundle, { autoplay: false, trackSceneInputs: true })
    let latest: SceneInput[] | undefined
    player.on('sceneInputs', inputs => { latest = inputs })
    const initial = latest
    await player.load(bundle, [{ method: 'show', args: ['alert', { name: 'Ada' }] }])
    const shown = latest
    await player.load(bundle)
    const empty = latest
    bundle.document.scenes[0]!.start = 'load'
    await player.load(bundle)
    player.dispose()
    return { initial, shown, empty, automatic: latest }
  })
  expect(snapshots).toEqual({
    initial: [], shown: [{ key: 1, scene: 'alert', data: { name: 'Ada' }, pending: [] }],
    empty: [], automatic: [{ key: 1, scene: 'alert', data: {}, pending: [] }],
  })
})

test('flush acknowledges earlier calls and rejects acknowledgments from replaced frames', async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ['src/player/isolated.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine' })
  await page.addScriptTag({ content: outputFiles[0]!.text })
  const observed = await page.evaluate(async () => {
    const { engine } = window as unknown as { engine: { createPlayer: typeof createPlayer } }
    const bundle: StageBundle = {
      version: 1, components: {}, modules: {},
      document: { version: 1, width: 300, height: 200, scenes: [{ id: 'scene', duration: 2000, layers: [] }], sequence: { scenes: ['scene'] } },
    }
    const player = await engine.createPlayer(document.body, bundle, { autoplay: false })
    player.seek(350)
    await player.flush()
    const time = player.state.time
    const flushed = player.flush().catch(error => error.message)
    await player.load(bundle, [{ method: 'seek', args: [1275] }])
    await player.flush()
    const restored = player.state.time
    const closed = player.flush().catch(error => error.message)
    player.dispose()
    return { time, restored, replaced: await flushed, closed: await closed }
  })
  expect(observed).toEqual({ time: 350, restored: 1275, replaced: 'Replaced by another document', closed: 'The player was closed' })
})

test('direct load refreshes scene inputs even when the new run reuses the same key', async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ['src/player/stage.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine', define: { 'process.env.NODE_ENV': '"production"' } })
  await page.addScriptTag({ content: outputFiles[0]!.text })
  const snapshots = await page.evaluate(async () => {
    const { engine } = window as unknown as { engine: { mountStage: typeof mountStage } }
    const bundle: StageBundle = {
      version: 1, components: {}, modules: {},
      document: { version: 1, width: 300, height: 200, scenes: [{ id: 'alert', layers: [] }] },
    }
    const player = engine.mountStage(document.body, bundle, { autoplay: false, trackSceneInputs: true })
    const events: SceneInput[][] = []
    player.on('sceneInputs', inputs => events.push(inputs))
    player.show('alert', { name: 'Ada' })
    player.seek(350)
    bundle.document.scenes[0]!.start = 'load'
    await player.load(bundle)
    player.seek(100)
    player.dispose()
    return events
  })
  expect(snapshots).toEqual([
    [],
    [{ key: 1, scene: 'alert', data: { name: 'Ada' }, pending: [] }],
    [{ key: 1, scene: 'alert', data: {}, pending: [] }],
  ])
})

test('renders a WebView gift in an imported RemakeLive Studio scene and isolates styles', async ({ page }) => {
  const source = `<script setup>const props = defineProps(['name', 'gift', 'color'])</script>
<template><div class="flex" :style="{ background: props.color }"><b data-motion="lines">{{ props.name }}</b><b data-motion="lines">{{ props.gift }}</b></div></template>
<style>b { color: rgb(1, 2, 3) }</style>`
  const clip = { part: 'lines', phase: 'enter' as const, effect: 'rise', ease: 'outExpo', start: 0, length: 10, strength: 100, stagger: 30, repeat: 1, x: 0, y: 0, scale: 90, rotate: 0, opacity: 0 }
  const bundle = await (await createNodeCompiler()).compile(importTikTools({
    version: 1, width: 800, height: 400,
    layers: [{ id: 'gift', name: 'Gift', source, trigger: 'gift', x: 50, y: 50, color: '#ff578c', text: '', seconds: 1, clips: [clip] }],
  }))
  const { outputFiles } = await build({ entryPoints: ['src/player/stage.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine', define: { 'process.env.NODE_ENV': '"production"' } })
  const adapter = await build({
    entryPoints: ['src/adapters/tiktools.ts'], bundle: true, write: false, format: 'iife', globalName: 'tiktools',
  })
  await page.setContent('<b id="outside">Page</b><div id="stage" style="width:400px;height:200px"></div>')
  await page.addScriptTag({ content: outputFiles[0]!.text })
  await page.addScriptTag({ content: adapter.outputFiles[0]!.text })
  await page.evaluate((value: any) => {
    const scope = globalThis as any
    scope.player = scope.engine.mountStage(document.querySelector('#stage'), value)
    const stop = scope.tiktools.connectTikTools(scope.player)
    const event = { type: 'live.gift', id: 'gift-1', user: { nickname: 'Luna' }, data: { giftName: 'Rosa' } }
    window.dispatchEvent(new CustomEvent('tiktools:overlay', { detail: { topic: 'live.event', data: { event } } }))
    stop()
  }, bundle as any)
  const names = page.locator('[data-layer] b')
  await expect(names).toHaveText(['Luna', 'Rosa'])
  await expect(names.first()).toHaveCSS('color', 'rgb(1, 2, 3)')
  await expect(names.last()).toHaveCSS('opacity', '1')
  await expect(page.locator('#outside')).not.toHaveCSS('color', 'rgb(1, 2, 3)')
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.evaluate(() => (globalThis as any).player.dispose())
  await expect(page.locator('#stage > *')).toHaveCount(0)
})

test('a fractional frame step across chapters wraps before the excluded preview end', async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ['src/player/stage.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine', define: { 'process.env.NODE_ENV': '"production"' } })
  await page.addScriptTag({ content: outputFiles[0]!.text })
  const times = await page.evaluate(() => {
    const { engine } = window as unknown as { engine: { mountStage: typeof mountStage } }
    const player = engine.mountStage(document.body, {
      version: 1, components: {}, modules: {},
      document: { version: 1, width: 300, height: 200, scenes: [
        { id: 'one', duration: 900, layers: [] },
        { id: 'two', duration: 1100, layers: [] },
      ], sequence: { scenes: ['one', 'two'] } },
    }, { autoplay: false })
    let tick: FrameRequestCallback
    window.requestAnimationFrame = callback => { tick = callback; return 1 }
    player.setPreviewRange({ start: 650, end: 1250 })
    const sample = (timestamps: number[]) => {
      player.seek(650)
      player.play()
      const times = timestamps.map(at => {
        tick(at)
        return player.state.time
      })
      player.pause()
      return times.slice(-2)
    }
    const frames = [
      sample([0, 250.3, 374.2, 600, 625]),
      sample([0, 250.3, 374.2, 1200, 1225]),
      sample([...Array.from({ length: 73 }, (_, i) => Math.round(6000 * i / 72) / 10), 625]),
    ]
    player.dispose()
    return frames
  })
  for (const frames of times) expect(frames.map(Math.round)).toEqual([650, 675])
})

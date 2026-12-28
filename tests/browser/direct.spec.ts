import { expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { importTikTools } from '../../src/adapters/tiktools.ts'
import { createNodeCompiler } from '../../src/compiler/node.ts'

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

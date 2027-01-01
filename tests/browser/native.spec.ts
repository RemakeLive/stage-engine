import { expect, test, type Page } from './catalog.ts'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const stage = (page: Page) => page.frameLocator('.stage iframe')
const sizes = [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900]] as const

test('a WebGL scene follows the timeline and works offline', async ({ page, context }, info) => {
  test.setTimeout(260_000)
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => message.type() === 'error' && problems.push(message.text()))
  await page.addInitScript(() => {
    const voices = new Set<AudioBufferSourceNode>()
    Object.assign(window, { voices })
    const create = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const node = create.call(this)
      // Disconnected sources can wait for an asynchronous ended event under software WebGL.
      const disconnect = node.disconnect.bind(node)
      node.disconnect = () => {
        voices.delete(node)
        disconnect()
      }
      voices.add(node)
      node.addEventListener('ended', () => voices.delete(node))
      return node
    }
  })
  const sounding = () => page.evaluate(() => Array.from((window as any).voices as Set<AudioBufferSourceNode>, node => Math.round(node.buffer!.duration)).sort((a,b) => a-b))
  await page.goto('/#webgl')
  await page.getByRole('button', { name: 'Pausar' }).click({ timeout: 60_000 })
  await expect(stage(page).locator('[aria-busy=true]')).toHaveCount(0, { timeout: 60_000 })
  // Without a graphics card a full picture takes seconds.
  await page.evaluate(() => (globalThis as any).stageControl.execute('update_layer', { scene: 'volcano', layer: 'volcano', changes: { props: { title: 'MISTI', labels: ['Cráter'], quality: 0.25 } } }))
  const seconds = new Intl.NumberFormat('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const seek = async (time: number) => {
    await page.getByLabel('Tiempo', { exact: true }).evaluate((input: HTMLInputElement, value) => {
      input.value = String(value)
      input.dispatchEvent(new Event('input'))
    }, time)
    await expect(page.locator('.transport output').first()).toContainText(seconds.format(time / 1000), { timeout: 30_000 })
    await expect(stage(page).locator('[aria-busy=true]')).toHaveCount(0, { timeout: 30_000 })
    // The frame that shows the change comes after the answer of the player.
    await page.waitForTimeout(1500)
    return page.locator('.stage').screenshot()
  }
  const cut = await seek(11500)
  const eruption = await seek(19000)
  expect(eruption.equals(cut)).toBe(false)
  await expect.poll(async () => (await seek(11500)).equals(cut), { timeout: 40_000 }).toBe(true)
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.evaluate(() => (window as any).stageControl.execute('set_rate', { rate: .25 }))
  await page.getByLabel('Activar audio', { exact: true }).click()
  await page.getByRole('button', { name: 'Simular sismo' }).click()
  await expect.poll(sounding, { timeout: 20000 }).toEqual([6, 9, 26])
  await page.getByRole('button', { name: 'Pausar' }).click()
  await expect.poll(sounding).toEqual([])
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const file = info.outputPath('misti.html')
  await (await download).saveAs(file)
  expect(await readFile(file, 'utf8')).not.toContain('http://localhost')
  await page.goto('about:blank')
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  // Without a graphics card the first frames are slow.
  const exported = page.frameLocator('iframe')
  await expect(exported.locator('canvas').first()).toBeVisible({ timeout: 60_000 })
  await expect(exported.locator('[aria-busy=true]')).toHaveCount(0, { timeout: 60_000 })
  await expect(exported.locator('[role=alert]')).toHaveCount(0)
  await page.evaluate(() => {
    const { stage } = window as any
    stage.pause()
    stage.seek(4900)
  })
  await expect(exported.getByText('5822', { exact: true })).toBeVisible()
  const canvas = await exported.locator('canvas').first().elementHandle()
  await page.getByText('Activar audio').click()
  await page.evaluate(() => {
    const { stage } = window as any
    stage.seek(25950)
  })
  await expect.poll(() => page.evaluate(() => (window as any).stage.state.time)).toBe(25950)
  await page.evaluate(() => {
    (window as any).stage.play()
  })
  await expect.poll(() => page.evaluate(() => (window as any).stage.state.time), { timeout: 20000 }).toBeLessThan(4000)
  expect(await canvas!.evaluate(node => node.isConnected)).toBe(true)
  await page.evaluate(() => { const { stage } = window as any; stage.setRate(.25); stage.seek(0) })
  await page.getByText('Simular sismo').click()
  await expect.poll(sounding, { timeout: 20000 }).toEqual(expect.arrayContaining([6, 26]))
  await expect(exported.getByText('Sismo cerca de Arequipa')).toBeVisible()
  expect(problems).toEqual([])
})

test('the isolated player lets components use workers and WebAssembly', async ({ page, request }) => {
  await page.goto('/#animation')
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Control' }).click()
  await expect(page.getByText('Control externo activo')).toBeVisible({ timeout: 30_000 })
  const source = `<script setup>
import { onMounted, ref } from 'vue'
const text = ref('')
onMounted(async () => {
  const wasm = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module
  const url = URL.createObjectURL(new Blob(['postMessage(6 * 7)'], { type: 'text/javascript' }))
  const answer = await new Promise(resolve => { new Worker(url).onmessage = event => resolve(event.data) })
  let network = 'open'
  try { await fetch(${JSON.stringify(new URL(page.url()).origin)}) } catch { network = 'closed' }
  text.value = [wasm, answer, !!new OffscreenCanvas(1, 1).getContext('2d'), network].join(' ')
})
</script>
<template><output>{{ text }}</output></template>`
  const response = await request.post('/control', { data: [
    { name: 'new_document' },
    { name: 'set_component', args: { id: 'probe', source } },
    { name: 'add_layer', args: { scene: 'main', layer: { id: 'probe', component: 'probe' } } },
  ] })
  expect(await response.json()).toMatchObject([{ result: {} }, { result: {} }, { result: {} }])
  await expect(stage(page).locator('output')).toHaveText('true 42 true closed')
})

for (const [width, height] of sizes) {
  test(`the editor fits in ${width} × ${height}`, async ({ page }) => {
    // This covers many interactive tab transitions; CI software rendering can be slow.
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height })
    await page.goto('/#overlay')
    const iframe = page.locator('.stage iframe')
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 30_000 })
    const box = (await iframe.boundingBox())!
    expect(box.width).toBeGreaterThan(Math.min(260, width * .7))
    expect(await page.locator(".triggers button").evaluateAll(buttons => buttons.every(button => button.scrollWidth <= button.clientWidth + 1))).toBe(true)
    const transport = (await page.locator('.transport').boundingBox())!
    expect(transport.y).toBeGreaterThanOrEqual(box.y + box.height - 1)
    for (const area of width > 900 ? [''] : ['Contenido', 'Editar', 'Lienzo']) {
      if (area) await page.getByLabel('Zona visible').getByRole('button', { name: area }).click()
      for (const tab of await page.getByRole('tab').all()) {
        if (!await tab.isVisible()) continue
        await tab.click()
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      }
    }
    if (width <= 900) {
      await page.getByRole("tab", { name: "Señales" }).click()
      const form = (await page.locator('.signals form').boundingBox())!, samples = (await page.locator('.samples').boundingBox())!
      expect(samples.y).toBeGreaterThanOrEqual(form.y + form.height)
    }
  })
}

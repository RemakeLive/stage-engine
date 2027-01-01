import { expect, test, type Page } from './catalog.ts'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type { StageDocument } from '../../src/index.ts'

const execute = (page: Page, name: string, args = {}) =>
  page.evaluate(([name, args]) => (window as any).stageControl.execute(name, args), [name, args])
const target = { scene: 'main', layer: 'left' }

const project: StageDocument = {
  version: 1, width: 900, height: 600,
  components: { Card: {
    source: '<script setup>defineProps(["size", "kind", "enabled", "tint"])</script><template><b>{{ size }} / {{ kind }} / {{ enabled }} / {{ tint }}</b></template>',
    controls: {
      size: { type: 'number', label: 'Size', min: 0, max: 100, step: 1, unit: 'px', default: 10 },
      kind: { type: 'option', options: ['plain', 'strong'], default: 'plain' },
      enabled: { type: 'boolean', default: true },
      tint: { type: 'color', default: '#112233' },
    },
  } },
  scenes: [{ id: 'main', start: 'load', layers: [
    { id: 'left', component: 'Card', props: { size: { $from: 'user.size', default: 20 } } },
    { id: 'right', component: 'Card', x: 400 },
  ] }],
}

test('typed overrides stay local and linked fallbacks survive reset, JSON and offline HTML', async ({ page }, info) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'set_document', { document: project })
  await execute(page, 'pause')
  await execute(page, 'select', target)
  const frame = page.frameLocator('.stage iframe')
  const left = frame.locator('[data-layer=left] b')
  const right = frame.locator('[data-layer=right] b')
  await expect(left).toHaveText('20 / plain / true / #112233')
  await expect(right).toHaveText('10 / plain / true / #112233')
  const panel = page.locator('[data-property=size]')
  await expect(panel).toContainText('Modificado')
  await panel.locator('input[type=number]').fill('26')
  await panel.locator('input[type=number]').press('Enter')
  await expect(left).toHaveText('26 / plain / true / #112233')
  expect((await execute(page, 'get_controls', target)).size).toMatchObject({ value: 26, override: { $from: 'user.size', default: 26 } })
  await panel.getByRole('button', { name: 'Restablecer Size' }).click()
  await expect(panel).toContainText('Heredado')
  expect((await execute(page, 'get_controls', target)).size).toEqual({ ...project.components.Card!.controls!.size, value: 10, override: { $from: 'user.size' } })
  await execute(page, 'show_scene', { scene: 'main', data: { user: { size: 48 } } })
  await expect(left).toHaveText('48 / plain / true / #112233')
  await execute(page, 'set_control', { ...target, name: 'size', value: 30 })
  expect((await execute(page, 'get_controls', target)).size.value).toBe(48)
  await expect(left).toHaveText('48 / plain / true / #112233')
  await page.locator('[data-property=kind] select').selectOption('strong')
  await page.locator('[data-property=enabled] input').uncheck()
  await page.locator('[data-property=tint] input[type=text]').fill('#228844')
  await page.locator('[data-property=tint] input[type=text]').press('Enter')
  await expect(left).toHaveText('48 / strong / false / #228844')
  await expect(right).toHaveText('10 / plain / true / #112233')
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [saved] = await Promise.all([
    page.waitForEvent('download'), page.getByText('Guardar como JSON', { exact: true }).click(),
  ])
  const json = await readFile(await saved.path()!)
  const authored = JSON.parse(json.toString())
  expect(authored.components.Card).toEqual(project.components.Card)
  expect(authored.scenes[0].layers[0].props).toEqual({ size: { $from: 'user.size', default: 30 }, kind: 'strong', enabled: false, tint: '#228844' })
  expect(authored.scenes[0].layers[1].props).toBeUndefined()
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'roundtrip.json', mimeType: 'application/json', buffer: json })
  await expect(left).toHaveText('30 / strong / false / #228844')
  const [html] = await Promise.all([page.waitForEvent('download'), execute(page, 'export_html')])
  const output = info.outputPath('offline.html')
  await html.saveAs(output)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(output).href)
  const standalone = page.frameLocator('iframe')
  await expect(standalone.locator('[data-layer=left] b')).toHaveText('30 / strong / false / #228844')
  await expect(standalone.locator('[data-layer=right] b')).toHaveText('10 / plain / true / #112233')
})

test('Engine previews on its original canvas and records one change without additional compiler requests', async ({ page }) => {
  const compilers: string[] = []
  page.on('request', request => {
    if (/\.wasm$|\/anime\.esm/.test(new URL(request.url()).pathname)) compilers.push(request.url())
  })
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  compilers.length = 0
  const motor = { scene: 'engine', layer: 'motor' }
  await execute(page, 'pause')
  await execute(page, 'seek', { time: 2700 })
  await execute(page, 'select', motor)
  const canvas = page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')
  await expect(canvas).toBeVisible()
  const node = (await canvas.elementHandle())!
  // Compare what the compositor presents. WebGL can discard its default framebuffer after drawing.
  const snapshot = async () => (await canvas.screenshot()).reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), 2166136261)
  const before = await snapshot()
  const slider = page.locator('[data-property=camera] input[type=range]')
  const input = (value: number, type: 'input' | 'change') => slider.evaluate((el: HTMLInputElement, { value, type }) => {
    el.valueAsNumber = value
    el.dispatchEvent(new Event(type, { bubbles: true }))
  }, { value, type })
  for (const angle of [12, 20, 28]) await input(angle, 'input')
  await expect.poll(snapshot).not.toBe(before)
  expect((await execute(page, 'get_controls', motor)).camera.value).toBe(0)
  await input(28, 'change')
  expect((await execute(page, 'get_controls', motor)).camera.value).toBe(28)
  expect((await execute(page, 'get_state')).state).toMatchObject({ playing: false, time: 2700 })
  await execute(page, 'undo')
  expect((await execute(page, 'get_controls', motor)).camera.value).toBe(0)
  await expect.poll(snapshot).toBe(before)
  expect((await execute(page, 'get_state')).canUndo).toBe(false)
  await execute(page, 'redo')
  const rotated = await snapshot()
  expect(rotated).not.toBe(before)
  await execute(page, 'set_control', { ...motor, name: 'spacing', value: 1.5 })
  await expect.poll(snapshot).not.toBe(rotated)
  const spaced = await snapshot()
  await execute(page, 'set_control', { ...motor, name: 'shellTint', value: '#ff0000' })
  await expect.poll(snapshot).not.toBe(spaced)
  expect(await node.evaluate(el => el.isConnected)).toBe(true)
  const result = await execute(page, 'get_state')
  expect(result.state).toMatchObject({ playing: false, time: 2700 })
  expect(result.failures).toEqual([])
  expect(compilers).toEqual([])
})

test('picking a Motor part exposes only its own offset alongside the shared layer controls', async ({ page }) => {
  const wasm: string[] = []
  page.on('request', request => { if (request.url().endsWith('.wasm')) wasm.push(request.url()) })
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  const motor = { scene: 'engine', layer: 'motor' }
  await execute(page, 'pause')
  await execute(page, 'seek', { time: 4717 })
  await execute(page, 'select', motor)
  const canvas = page.frameLocator('.stage iframe').locator('canvas')
  const node = (await canvas.elementHandle())!
  const snapshot = () => canvas.screenshot()
  await page.locator('.objects [data-object=lens]').click()
  const offset = page.locator('[data-property=lensOffset]')
  const slider = offset.locator('input[type=range]')
  await expect(slider).toBeVisible()
  await expect(page.locator('[data-property=rotorOffset]')).toHaveCount(0)
  await expect(page.locator('[data-property=camera]')).toBeVisible()
  const part = { ...motor, object: 'lens' }
  // Canvas screenshots include the editor overlay. Compare with the same selection.
  await expect(page.locator('.object-box')).toHaveAttribute('data-object', 'lens')
  const before = await snapshot()
  await slider.evaluate((el: HTMLInputElement) => {
    el.valueAsNumber = .75
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect.poll(async () => before.equals(await snapshot())).toBe(false)
  expect((await execute(page, 'get_controls', part)).lensOffset.value).toBe(0)
  await slider.dispatchEvent('change')
  const values = await execute(page, 'get_controls', part)
  expect(Object.keys(values)).toEqual(['lensOffset'])
  expect(values.lensOffset).toMatchObject({ value: .75, override: .75 })
  await expect(offset).toContainText('Modificado')
  await page.locator('.objects [data-object=rotor]').click()
  await expect(page.locator('[data-property=rotorOffset] input[type=number]')).toHaveValue('0')
  await expect(offset).toHaveCount(0)
  await execute(page, 'undo')
  expect((await execute(page, 'get_state')).canUndo).toBe(false)
  await page.locator('.objects [data-object=lens]').click()
  await expect(page.locator('.object-box')).toHaveAttribute('data-object', 'lens')
  await expect.poll(async () => before.equals(await snapshot())).toBe(true)
  await execute(page, 'redo')
  const doc = await execute(page, 'get_document', { sources: true })
  expect(doc.scenes[0].layers[0].props).toEqual({ lensOffset: .75 })
  await page.locator('.objects [data-object=lens]').click()
  await offset.getByRole('button', { name: /Restablecer/ }).click()
  await expect(offset).toContainText('Heredado')
  expect((await execute(page, 'get_state')).state).toMatchObject({ time: 4717, playing: false })
  expect(await node.evaluate(el => el.isConnected)).toBe(true)
  expect(wasm).toHaveLength(2)
  await execute(page, 'set_document', { document: doc })
  expect((await execute(page, 'get_controls', part)).lensOffset.value).toBe(.75)
})

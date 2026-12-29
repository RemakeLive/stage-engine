import { expect, test, type Page } from '@playwright/test'

const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(([name, args]) => (window as any).stageControl.execute(name, args), [name, args])

async function start(page: Page, hash = 'animation') {
  await page.goto('/#' + hash)
  await page.waitForFunction(() => 'stageControl' in window)
  await command(page, 'pause')
}

async function coordinates(page: Page, width = 800, height = 600) {
  const rect = (await page.locator('.stage iframe').boundingBox())!
  return (x: number, y: number) => [rect.x + x * rect.width / width, rect.y + y * rect.height / height] as const
}

test('the motor reuses depth-tested IDs for point queries, without reading during playback or seek', async ({ page }) => {
  await start(page, 'engine')
  const motor = page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')
  await motor.evaluate(element => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2')!
    const reads: number[][] = []
    ;(element as any).reads = reads
    gl.readPixels = new Proxy(gl.readPixels, {
      apply(target, context, args) {
        const start = performance.now()
        const result = Reflect.apply(target, context, args)
        reads.push([args[2], args[3], performance.now() - start])
        return result
      },
    })
  })
  const reads = () => motor.evaluate(element => (element as any).reads as number[][])
  await command(page, 'play')
  await expect.poll(async () => (await command(page, 'get_state')).state.time).toBeGreaterThan(0)
  await command(page, 'pause')
  await command(page, 'seek', { time: 4717 })
  expect(await reads()).toEqual([])
  const point = await coordinates(page, 978, 557)
  const picked = page.locator('.canvas .object-box')
  for (const [x, y, id, name] of [[420, 315, 'bezel', 'Aro'], [550, 238, 'lens', 'Lente'], [767, 111, 'rotor', 'Rotor']] as const) {
    await page.mouse.click(...point(x, y))
    await expect(picked).toHaveAttribute('data-object', id)
    await expect(page.locator('.objects [aria-pressed=true]')).toHaveText(name)
    await expect(page.locator('.panel .picked-object')).toHaveText(name)
    await expect(page.locator('.track.chosen .clip')).toContainText(name)
    expect((await command(page, 'get_state')).selection).toMatchObject({ scene: 'engine', layer: 'motor', object: id })
  }
  await expect(page.locator('.outline .layer')).toHaveCount(1)
  await command(page, 'seek', { time: 2700 })
  await expect(page.locator('.objects [data-object=vents]')).toHaveCount(1)
  await page.mouse.click(...point(489, 278))
  await expect(picked).toHaveAttribute('data-object', 'vents')
  await command(page, 'seek', { time: 4717 })
  await expect(picked).toHaveCount(0)
  await expect(page.locator('.canvas .box.chosen span')).toHaveText('Motor')
  await page.mouse.click(...point(699, 168))
  await expect(page.locator('.canvas .box.chosen')).toHaveCount(0)
  const queries = await reads()
  expect(queries.map(([w, h]) => [w, h])).toEqual(Array(5).fill([2, 2]))
  console.log('Motor GPU readback (ms)', queries.map(([, , elapsed]) => elapsed))
})

test('DOM and SVG targets share the layer selection, with keyboard hierarchy and Alt cycling', async ({ page }) => {
  await start(page)
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Face: { source: `<template>
      <div data-stage-object="body" data-stage-name="Caja">
        <svg width="800" height="600">
          <rect data-stage-object="pad" x="200" y="100" width="400" height="400" fill="blue"/>
          <circle data-motion="dot" data-stage-name="Punto" cx="400" cy="300" r="90" fill="red"/>
          <rect data-stage-object="frame" x="100" y="50" width="600" height="500" fill="transparent" stroke="red" stroke-width="20"/>
        </svg>
      </div>
    </template>` } },
    scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'face', component: 'Face' }] }],
    sequence: { scenes: ['main'] },
  } })
  await command(page, 'pause')
  await expect(page.frameLocator('.stage iframe').locator('circle')).toBeVisible()
  const point = await coordinates(page)
  const picked = page.locator('.object-box')
  await page.mouse.click(...point(100, 300))
  await expect(picked).toHaveText('frame')
  await page.mouse.click(...point(400, 300))
  await expect(picked).toHaveText('Punto')
  await page.keyboard.press('Escape')
  await expect(picked).toHaveText('Caja')
  await page.keyboard.press('Enter')
  await expect(picked).toHaveText('Punto')
  await page.keyboard.down('Alt')
  await page.mouse.click(...point(400, 300))
  await page.keyboard.up('Alt')
  await expect(picked).toHaveText('pad')
  await page.locator('.objects [data-object=dot]').click()
  await expect(picked).toHaveText('Punto')
  await page.getByRole('tab', { name: 'Movimiento' }).click()
  await expect(page.getByRole('combobox', { name: 'Elemento', exact: true })).toHaveValue('dot')
  await command(page, 'update_layer', { scene: 'main', layer: 'face', changes: { hidden: true } })
  await expect(picked).toHaveCount(0)
  await expect(page.locator('.objects')).toHaveCount(0)
  expect((await command(page, 'get_state')).selection).toEqual({ scene: 'main', layer: 'face', motion: null })
})

test('a rotated Canvas picker receives backing pixels, projects bounds and lets transparent points through', async ({ page }) => {
  await start(page)
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: {
      Base: { source: '<template><div style="background:#157"></div></template>' },
      Panel: { source: `<script setup>
import { onMounted, useTemplateRef } from 'vue'
import { useObjectPicker } from '@remakelive/stage-engine/component'
const panel = useTemplateRef('panel')
onMounted(() => panel.value.getContext('2d').fillRect(0, 0, 800, 1200))
useObjectPicker(panel, {
  objects: () => [{ id: 'left', name: 'Panel', bounds: { x: 0, y: 0, width: 800, height: 1200 } }],
  pick: (x, y) => x < 800 ? 'left' : null,
})
</script><template><canvas ref="panel" width="1600" height="1200" style="width:100%;height:100%" /></template>` },
    },
    scenes: [{ id: 'main', duration: 5000, layers: [
      { id: 'base', component: 'Base' },
      { id: 'panel', component: 'Panel', rotate: 90, scale: .5 },
    ] }],
    sequence: { scenes: ['main'] },
  } })
  await command(page, 'pause')
  await expect(page.frameLocator('.stage iframe').locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Alejar', exact: true }).click()
  const point = await coordinates(page)
  await page.mouse.click(...point(400, 200))
  const picked = page.locator('.object-box')
  await expect(picked).toHaveText('Panel')
  const rect = (await picked.boundingBox())!
  const [x, y] = point(250, 100)
  expect(rect.x).toBeCloseTo(x, 0)
  expect(rect.y).toBeCloseTo(y, 0)
  expect(rect.width).toBeCloseTo(point(550, 300)[0] - x, 0)
  expect(rect.height).toBeCloseTo(point(550, 300)[1] - y, 0)
  await page.mouse.click(...point(400, 400))
  await expect(page.locator('.canvas .box.chosen span')).toHaveText('base')
  await expect(picked).toHaveCount(0)
})

test('stacked scenes inspect the hit instance even when the same object ID is visible twice', async ({ page }) => {
  await start(page)
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Card: { source: `<script setup>
import { useLayer } from '@remakelive/stage-engine/component'
const { data } = useLayer()
</script><template><svg width="800" height="600">
  <rect data-stage-object="card" :data-stage-name="data.label" :x="data.x" y="150" width="300" height="300" fill="red"/>
</svg></template>` } },
    scenes: [{ id: 'alert', start: { signal: 'notify' }, overlap: 'stack', limit: 2, layers: [{ id: 'face', component: 'Card' }] }],
  } })
  await command(page, 'pause')
  const send = (label: string, x: number) => command(page, 'send_signal', { name: 'notify', data: { label, x } })
  await send('First', 100)
  await send('Second', 300)
  await expect(page.frameLocator('.stage iframe').locator('[data-stage-object=card]')).toHaveCount(2)
  const point = await coordinates(page)
  const picked = page.locator('.object-box')
  for (const [click, left, name] of [[350, 300, 'Second'], [200, 100, 'First']] as const) {
    await page.mouse.click(...point(click, 300))
    await expect(picked).toHaveText(name)
    await expect(page.locator('.objects [aria-pressed=true]')).toHaveText(name)
    expect((await picked.boundingBox())!.x).toBeCloseTo(point(left, 150)[0], 0)
  }
  // The stack limit evicts the picked instance. Never transfer its selection to a sibling.
  await send('Third', 500)
  await expect(picked).toHaveCount(0)
  await expect(page.locator('.objects [data-object=card]')).toHaveText('Third')
})

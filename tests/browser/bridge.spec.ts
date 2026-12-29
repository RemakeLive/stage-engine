import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('Dos orillas picks both characters, retimes the crossing and exports without compilers', async ({ page }, info) => {
  const wasm: string[] = []
  page.on('request', req => { if (req.url().endsWith('.wasm')) wasm.push(req.url()) })
  await page.goto('/#bridge')
  await page.waitForFunction(() => 'stageControl' in window)
  const call = (name: string, args = {}) =>
    page.evaluate(([n, a]) => (window as any).stageControl.execute(n, a), [name, args])
  await call('pause')
  await call('seek', { time: 0 })
  const canvas = page.frameLocator('iframe').locator('canvas')
  const image = () => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL())
  await expect(canvas).toBeVisible()
  const rect = (await canvas.boundingBox())!
  for (const [x, id] of [[93, 'sol'], [447, 'bit']] as const) {
    await page.mouse.click(rect.x + rect.width * x / 540, rect.y + rect.height * 450 / 960)
    await expect(page.locator('.object-box')).toHaveAttribute('data-object', id)
  }
  const target = { scene: 'crossing', layer: 'islands' }
  await call('set_control', { ...target, name: 'armor', value: '#ff0088' })
  await call('seek', { time: 4350 })
  const partial = await image()
  await call('seek', { time: 8050 })
  const end = await image()
  expect(end === partial).toBe(false)
  await call('update_motion', { ...target, index: 1, changes: { delay: 6900 } })
  await call('seek', { time: 4350 })
  expect((await image()) === partial).toBe(false)
  // A late landing must start construction, not skip to the reunion.
  // The camera only pushes in while walking. Check projected width so
  // walking towards the centre cannot cancel out the camera movement.
  const actor = page.locator('.object-box[data-object=bit]')
  const width = () => actor.evaluate(el => el.getBoundingClientRect().width)
  await call('seek', { time: 6850 })
  await expect(actor).toBeVisible()
  const before = await width()
  await call('seek', { time: 8200 })
  await expect.poll(width).toBeCloseTo(before, 0)
  await call('seek', { time: 9850 })
  await expect.poll(width).toBeGreaterThan(before * 1.1)
  await call('seek', { time: 8200 })
  await expect.poll(width).toBeCloseTo(before, 0)
  await call('undo')
  await call('seek', { time: 4350 })
  expect((await image()) === partial).toBe(true)
  expect(wasm).toEqual([])
  const download = page.waitForEvent('download')
  await call('export_html')
  const file = info.outputPath('bridge.html')
  await (await download).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => 'stage' in window)
  for (const [time, expected] of [[8050, end], [4350, partial]] as const) {
    await page.evaluate(async ms => {
      const { stage } = window as any
      stage.pause()
      stage.seek(ms)
      await stage.flush()
    }, time)
    expect((await image()) === expected).toBe(true)
  }
})

test('the standalone portrait holds the reunion for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/bridge.html')
  await page.waitForFunction(() => 'stage' in window)
  const at = async (ms: number) => {
    await page.evaluate(async ms => {
      const { stage } = window as any
      stage.pause()
      stage.seek(ms)
      await stage.flush()
    }, ms)
    return page.frameLocator('iframe').locator('canvas').evaluate(el => (el as HTMLCanvasElement).toDataURL())
  }
  const held = await at(0)
  expect(await at(4350) === held).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(async () => (await at(0)) === held).toBe(false)
})

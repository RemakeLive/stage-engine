import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const call = (page: Page, name: string, args = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

// Retain pixels only in this test to compare canvases without iframe resampling.
function retainFrames() {
  HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
    apply(get, canvas, args) {
      if (args[0] === 'webgl2') args[1] = { ...args[1], preserveDrawingBuffer: true }
      return Reflect.apply(get, canvas, args)
    },
  })
}

async function frame(page: Page) {
  const layer = page.frameLocator('iframe').locator('[data-layer=motor]')
  await expect(layer).toHaveCSS('top', '653px')
  await expect(layer).toHaveCSS('height', '614px')
  return layer.locator('canvas').evaluate(async element => {
    await new Promise(requestAnimationFrame)
    const canvas = element as HTMLCanvasElement
    return { width: canvas.clientWidth, height: canvas.clientHeight, png: canvas.toDataURL() }
  })
}

test('a lens edit survives undo, a portrait handoff and all five offline checkpoints', async ({ page }, info) => {
  test.setTimeout(90_000)
  await page.context().addInitScript(retainFrames)
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  await call(page, 'seek', { time: 4717 })
  const rect = (await page.locator('.stage iframe').boundingBox())!
  await page.mouse.click(rect.x + rect.width * 550 / 978, rect.y + rect.height * 238 / 557)
  await expect(page.locator('.panel .picked-object')).toHaveText('Lente')
  await expect(page.locator('.group-name.current')).toContainText('Lente')
  await page.locator('.target-name[data-motion-index="6"]').click()
  await expect(page.getByRole('spinbutton', { name: 'Elemento del desfase' })).toHaveValue('11')
  const start = page.getByRole('spinbutton', { name: 'Inicio del movimiento ms' })
  await start.fill('2900')
  await start.press('Enter')
  await expect(page.locator('.diamond').first()).toHaveAccessibleName(/4600 ms/)
  const curve = page.getByLabel('Curva', { exact: true })
  const ease = 'cubic-bezier(0.25,0.1,0.25,1)'
  await curve.fill(ease)
  await curve.blur()
  await call(page, 'set_playback_range', { start: 4600, end: 4900 })
  await call(page, 'play')
  await expect.poll(async () => (await call(page, 'get_state')).state.time).not.toBe(4717)
  await call(page, 'pause')
  const state = await call(page, 'get_state')
  expect(state.state.time).toBeGreaterThanOrEqual(4600)
  expect(state.state.time).toBeLessThan(4900)
  expect(state.selection.object).toBe('lens')
  await call(page, 'undo')
  await expect(curve).toHaveValue('linear')
  await call(page, 'redo')
  await expect(curve).toHaveValue(ease)
  await page.getByLabel('Formato del lienzo').selectOption('1')
  await expect(page.getByText('Guardado en este navegador', { exact: true })).toBeVisible()
  const edited = await call(page, 'get_document')
  expect(edited.scenes[0].layers[0].motions[6]).toMatchObject({ delay: 200, ease })
  expect(edited).toMatchObject({ width: 1080, height: 1920 })
  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  expect(await call(page, 'get_document')).toEqual(edited)
  const pending = page.waitForEvent('download')
  await call(page, 'export_html')
  const file = info.outputPath('motor.html')
  await (await pending).saveAs(file)
  const offline = await page.context().newPage()
  await page.context().setOffline(true)
  await offline.goto(pathToFileURL(file).href)
  await offline.waitForFunction(() => 'stage' in window)
  const seen = new Set<string>()
  for (const time of [0, 1500, 2700, 4717, 5400, 1500]) {
    await call(page, 'seek', { time })
    await offline.evaluate(async time => {
      const { stage } = window as any
      stage.pause()
      stage.seek(time)
      await stage.flush()
    }, time)
    const preview = await frame(page)
    expect(preview.width).toBe(1080)
    expect(preview.height).toBe(614)
    const exported = await frame(offline)
    expect(exported.png === preview.png, 'Motor at ' + time + ' ms').toBe(true)
    seen.add(preview.png)
  }
  expect(seen.size).toBeGreaterThanOrEqual(4)
})

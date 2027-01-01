import { expect, test, type Page } from './catalog.ts'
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
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const transport = page.locator('.transport')
  const menu = transport.getByLabel('Tramo de reproducción')
  const clock = transport.getByRole('button', { name: 'Ir a un tiempo exacto' })
  await clock.click()
  const playhead = transport.getByLabel('Cabezal (ms)')
  await expect(playhead).toBeFocused()
  await expect(clock).toHaveAttribute('aria-expanded', 'true')
  await playhead.fill('4717')
  await playhead.press('Enter')
  await expect(clock).toBeFocused()
  await expect(clock).toHaveText('4,717 s')
  await expect(clock).toHaveAccessibleName('4,717 s · Ir a un tiempo exacto')
  await expect(clock).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await call(page, 'get_state')).state.time).toBe(4717)
  await expect(button('Reproducir')).toBeVisible()
  const rect = (await page.locator('.stage iframe').boundingBox())!
  await page.mouse.click(rect.x + rect.width * 550 / 978, rect.y + rect.height * 238 / 557)
  await expect(page.locator('.panel .picked-object')).toHaveText('Lente')
  await expect(page.locator('.group-name.current')).toContainText('Lente')
  await page.locator('.target-name[data-motion-index="6"]').click()
  await expect(page.getByRole('spinbutton', { name: 'Elemento del desfase' })).toHaveValue('11')
  const start = page.getByRole('spinbutton', { name: 'Inicio del movimiento ms' })
  await expect(start).toHaveValue('2700')
  await expect(page.locator('.diamond').first()).toHaveAccessibleName(/4400 ms/)
  await start.fill('2900')
  await start.press('Enter')
  await expect(page.locator('.diamond').first()).toHaveAccessibleName(/4600 ms/)
  const curve = page.getByLabel('Curva', { exact: true })
  const ease = 'cubic-bezier(0.25,0.1,0.25,1)'
  await curve.fill(ease)
  await curve.blur()
  await menu.click()
  for (const [label, value] of [['Inicio (ms)', '4600'], ['Fin (ms)', '4900']] as const) {
    const field = transport.getByLabel(label)
    await field.fill(value)
    // Deliver a player update while the draft is focused, before change fires.
    const time = value === '4600' ? 4718 : 4717
    await call(page, 'seek', { time })
    await expect(clock).toHaveText(time === 4718 ? '4,718 s' : '4,717 s')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue(value)
    await field.press('Tab')
    await expect(field).toHaveValue(value)
  }
  await button('Repetir tramo').click()
  await expect(button('Repetir tramo')).toHaveAttribute('aria-pressed', 'true')
  await menu.click()
  await page.evaluate(() => {
    let last = 0
    window.addEventListener('message', ({ data, source }) => {
      if (source !== document.querySelector<HTMLIFrameElement>('.stage iframe')?.contentWindow ||
        data?.kind !== 'event' || data.type !== 'state' || !data.detail.playing) return
      if (data.detail.time < last) Object.assign(window, { wrapped: true })
      last = data.detail.time
    })
  })
  await button('Reproducir').click()
  await page.waitForFunction(() => 'wrapped' in window)
  await button('Pausar').click()
  const state = await call(page, 'get_state')
  expect(state.state.time).toBeGreaterThanOrEqual(4600)
  expect(state.state.time).toBeLessThan(4900)
  expect(state.selection.object).toBe('lens')
  await button('Deshacer').click()
  await expect(curve).toHaveValue('linear')
  await button('Rehacer').click()
  await expect(curve).toHaveValue(ease)
  await page.getByLabel('Formato del lienzo').selectOption('1')
  await expect(page.getByText('Guardado en este navegador', { exact: true })).toBeVisible()
  const edited = await call(page, 'get_document')
  expect(edited.scenes[0].layers[0].motions[6]).toMatchObject({ delay: 200, ease })
  expect(edited).toMatchObject({ width: 1080, height: 1920 })
  await button('Proyecto').click()
  const json = page.waitForEvent('download')
  await page.getByText('Guardar como JSON', { exact: true }).click()
  const path = info.outputPath('motor.json')
  await (await json).saveAs(path)
  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  expect(await call(page, 'get_document')).toEqual(edited)
  await page.goto('/#animation')
  await page.reload()
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=title] header')).toBeVisible()
  await page.locator('input[type=file][accept*=json]').setInputFiles(path)
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')).toBeVisible({ timeout: 15000 })
  if (await button('Pausar').isVisible()) await button('Pausar').click()
  expect(await call(page, 'get_document')).toEqual(edited)
  const pending = page.waitForEvent('download')
  await button('Exportar HTML').click()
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

test.describe('English keyboard and reduced motion', () => {
  test.use({ locale: 'en-US', reducedMotion: 'reduce' })

  test('exact seeking respects reduced motion, cancellation and project history', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await page.context().addInitScript(retainFrames)
    await page.goto('/#engine')
    await page.waitForFunction(() => 'stageControl' in window)
    const transport = page.locator('.transport')
    const menu = transport.getByLabel('Playback range')
    const field = transport.getByLabel('Playhead (ms)')
    const go = transport.getByRole('button', { name: 'Pause and go' })
    const canvas = page.frameLocator('iframe').locator('[data-layer=motor] canvas')
    const pixels = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())
    const state = () => call(page, 'get_state')
    const before = await state()
    await menu.press('Enter')
    await field.fill('2700')
    await expect(field).toBeInViewport({ ratio: 1 })
    await expect(go).toBeInViewport({ ratio: 1 })
    await go.click()
    await expect.poll(async () => (await state()).state.time).toBe(2700)
    const assembled = await pixels()
    await menu.press('Enter')
    await field.fill('6000')
    await field.press('Enter')
    await expect(field).toBeVisible()
    await field.press('Escape')
    await expect(menu).toBeFocused()
    expect((await state()).state.time).toBe(2700)
    const clock = transport.getByRole('button', { name: 'Go to exact time' })
    await clock.press('Enter')
    await expect(field).toBeFocused()
    await field.press('Escape')
    await expect(clock).toBeFocused()
    await clock.press('Space')
    await expect(field).toHaveValue('')
    await field.fill('4717.25')
    await field.press('Enter')
    await expect.poll(async () => (await state()).state.time).toBe(4717.25)
    expect((await pixels()) === assembled).toBe(true)
    expect((await state()).canUndo).toBe(before.canUndo)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(async () => (await pixels()) !== assembled).toBe(true)
  })
})

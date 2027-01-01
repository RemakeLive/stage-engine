import { expect, test, type Page } from './catalog.ts'
import { pathToFileURL } from 'node:url'
import type { StagePlayer } from '../../src/player/index.ts'

type PlayerWindow = { stage: StagePlayer }

test.use({ viewport: { width: 978, height: 557 }, reducedMotion: 'no-preference' })

async function frame(page: Page, time: number) {
  await page.evaluate(ms => {
    const { stage } = window as unknown as PlayerWindow
    stage.pause()
    stage.seek(ms)
  }, time)
  await page.waitForFunction(ms => (window as unknown as PlayerWindow).stage.state.active[0]?.time === ms, time)
  return page.screenshot()
}

test('engine.html plays just the motor and can seek backwards to the same view', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/engine.html')
  await page.waitForFunction(() => 'stage' in window)
  await expect(page.locator('button, nav, header, aside')).toHaveCount(0)
  const player = page.frameLocator('iframe')
  await expect(player.locator('canvas')).toHaveCount(1)
  await expect(player.getByRole('alert')).toHaveCount(0)
  await page.waitForFunction(() => (window as unknown as PlayerWindow).stage.state.active.some(scene => scene.time > 0))

  const assembled = await frame(page, 2700)
  const optics = await frame(page, 4717)
  const gears = await frame(page, 1500)
  expect(assembled.equals(optics)).toBe(false)
  expect(gears.equals(optics)).toBe(false)
  expect(assembled.equals(await frame(page, 2700))).toBe(true)
  expect((await frame(page, 0)).equals(await frame(page, 5400))).toBe(true)
  expect(errors).toEqual([])
})

test('the original studio opens the motor on demand and exports a standalone animation', async ({ page }, info) => {
  test.setTimeout(60_000)
  const wasm: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('.wasm')) wasm.push(request.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await expect(page.getByRole('tab', { name: 'Diseño' })).toBeVisible()
  await expect(page.frameLocator('iframe').locator('[data-layer=motor] canvas')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const file = info.outputPath('engine.html')
  await (await download).saveAs(file)
  expect(wasm).toHaveLength(2)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => 'stage' in window)
  const first = await frame(page, 1500)
  expect(first.equals(await frame(page, 2700))).toBe(false)
  await expect(page.frameLocator('iframe').getByRole('alert')).toHaveCount(0)
})

test('reduced motion shows the assembled motor at every time', async ({ page }) => {
  await page.goto('/engine.html')
  await page.waitForFunction(() => 'stage' in window)
  const assembled = await frame(page, 2700)
  const open = await frame(page, 4717)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => (await frame(page, 4717)).equals(assembled)).toBe(true)
  expect((await frame(page, 1000)).equals(assembled)).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(async () => (await frame(page, 4717)).equals(open)).toBe(true)
})

async function resetWebGL(page: Page) {
  const canvas = page.frameLocator('iframe').locator('canvas')
  await canvas.evaluate(async element => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2')!
    const reset = gl.getExtension('WEBGL_lose_context')
    if (!reset) throw new Error('Expected WEBGL_lose_context support')
    await new Promise<void>(resolve => {
      element.addEventListener('webglcontextlost', () => {
        element.addEventListener('webglcontextrestored', () => resolve(), { once: true })
        requestAnimationFrame(() => reset.restoreContext())
      }, { once: true })
      reset.loseContext()
    })
  })
}

test('the motor redraws at the current time after a WebGL reset', async ({ page }) => {
  await page.goto('/engine.html')
  await page.waitForFunction(() => 'stage' in window)
  const assembled = await frame(page, 2700)
  await resetWebGL(page)
  await expect.poll(async () => (await page.screenshot()).equals(assembled)).toBe(true)
})

async function pauseStudio(page: Page, time: number) {
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async time => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('seek', { time })
  }, time)
  await expect(page.frameLocator('iframe').locator('[data-layer=motor] canvas')).toBeVisible()
}

test('the first scoped CSS edit of Motor.vue applies without a second compiler and survives reload', async ({ page }) => {
  const compilerRequests: string[] = []
  page.on('request', request => {
    if (/\.wasm$|\/anime\.esm/.test(new URL(request.url()).pathname)) compilerRequests.push(request.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await pauseStudio(page, 2700)
  compilerRequests.length = 0
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('Motor')
  const input = page.getByLabel('Código fuente')
  const source = await input.inputValue()
  expect(source).toContain('width: 100%;')
  await input.fill(source.replace('width: 100%;', 'width: 95%;'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  const canvas = page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')
  await expect.poll(() => canvas.evaluate(element => parseFloat(getComputedStyle(element).width))).toBeCloseTo(978 * .95, 0)
  await page.waitForFunction(() => localStorage.getItem('stage-engine:document')?.includes('width: 95%;'))
  expect(compilerRequests).toEqual([])
  await page.reload()
  await expect.poll(() => canvas.evaluate(element => parseFloat(getComputedStyle(element).width))).toBeCloseTo(978 * .95, 0)
  expect(compilerRequests.filter(url => url.endsWith('.wasm'))).toHaveLength(2)
})

test('the paused motor is selectable through its painted pixels, including after context recovery', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await pauseStudio(page, 2700)
  const stage = page.locator('.stage')
  const chosen = page.locator('.canvas .box.chosen span')
  await stage.click()
  await expect(chosen).toHaveText('Motor')
  await stage.click({ position: { x: 20, y: 20 } })
  await expect(chosen).toHaveCount(0)
  await resetWebGL(page)
  await stage.click()
  await expect(chosen).toHaveText('Motor')
})

test.describe('touch selection with reduced motion', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

  test('the static motor accepts taps and its transparent background clears selection', async ({ page }) => {
    await pauseStudio(page, 0)
    const stage = page.locator('.stage')
    const chosen = page.locator('.canvas .box.chosen span')
    await stage.tap()
    await expect(chosen).toHaveText('Motor')
    await stage.tap({ position: { x: 20, y: 20 } })
    await expect(chosen).toHaveCount(0)
  })
})

test('Motor submits only visible mesh ranges and batches a complete assembly', async ({ page }) => {
  await page.goto('/engine.html')
  await page.waitForFunction(() => 'stage' in window)
  await frame(page, 1000)
  const canvas = page.frameLocator('iframe').locator('canvas')
  await canvas.evaluate(element => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2')!
    const calls: [number, number][] = []
    Object.assign(element, { calls })
    const draw = gl.drawElements.bind(gl)
    gl.drawElements = (mode, count, type, offset) => {
      calls.push([offset / Uint32Array.BYTES_PER_ELEMENT, count])
      draw(mode, count, type, offset)
    }
  })
  async function ranges(time: number) {
    await frame(page, time)
    return canvas.evaluate(element =>
      (element as HTMLCanvasElement & { calls: [number, number][] }).calls.splice(0))
  }
  const full = await ranges(2700)
  expect(full).toHaveLength(1)
  expect(full[0]![0]).toBe(0)
  expect(await ranges(0)).toEqual([])
  for (const time of [250, 1500, 4717]) {
    const partial = await ranges(time)
    expect(partial.length).toBeGreaterThan(0)
    let total = 0
    let last = -1
    for (const [start, count] of partial) {
      expect(start).toBeGreaterThan(last)
      expect(count).toBeGreaterThan(0)
      expect(count % 3).toBe(0)
      last = start + count
      total += count
    }
    expect(last).toBeLessThanOrEqual(full[0]![1])
    expect(total).toBeLessThan(full[0]![1])
  }
  expect(await ranges(2700)).toEqual(full)
})

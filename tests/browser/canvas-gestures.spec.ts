import { expect, test, type Page } from './catalog.ts'

const command = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function openProject(page: Page, x: number, y: number) {
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Box: { source: '<template><div style="background:red"></div></template>' } },
    scenes: [{ id: 'main', duration: 5000, layers: [{ id: 'box', component: 'Box', x, y, width: 200, height: 100 }] }],
    sequence: { scenes: ['main'] },
  } })
  await command(page, 'pause')
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=box]')).toHaveCSS('left', `${x}px`)
}

async function points(page: Page) {
  const rect = (await page.locator('.stage iframe').boundingBox())!
  return (x: number, y: number) => [rect.x + x * rect.width / 800, rect.y + y * rect.height / 600] as const
}

const position = async (page: Page) => {
  const { scenes } = await command(page, 'get_document')
  const { x, y } = scenes[0].layers[0]
  return { x, y }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await openProject(page, 100, 105)
})

test('releasing a drag cannot edit another project with the same scene and layer IDs', async ({ page }) => {
  const point = await points(page)
  const measure = page.locator('.canvas .measure')
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.mouse.move(...point(270, 185))
  await expect(measure).toBeVisible()
  await openProject(page, 400, 250)
  await expect(measure).toHaveCount(0)
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 400, y: 250 })
  await command(page, 'undo')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('a drag queued behind cross-project undo cannot commit into the restored project', async ({ page }) => {
  await openProject(page, 400, 250)
  const point = await points(page)
  await page.mouse.move(...point(500, 300))
  await page.mouse.down()
  await page.mouse.move(...point(570, 330))
  await expect(page.locator('.canvas .measure')).toBeVisible()
  await page.evaluate(() => {
    // Queue undo from the capture phase, before canvas handles this pointer-up.
    document.addEventListener('pointerup', () => {
      void (window as any).stageControl.execute('undo')
    }, { capture: true, once: true })
  })
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 100, y: 105 })
  expect((await command(page, 'get_state')).canRedo).toBe(true)
})

test('editing the placement of another layer restores the active drag preview', async ({ page }) => {
  await command(page, 'add_layer', { scene: 'main', layer: {
    id: 'other', component: 'Box', x: 600, y: 400, width: 100, height: 80,
  } })
  const point = await points(page)
  const frame = page.frameLocator('.stage iframe')
  const layer = frame.locator('[data-layer=box]')
  const measure = page.locator('.canvas .measure')
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.mouse.move(...point(270, 185))
  await expect(measure).toBeVisible()
  await expect(layer).not.toHaveCSS('left', '100px')

  await command(page, 'update_layer', { scene: 'main', layer: 'other', changes: { x: 625 } })
  await expect(measure).toHaveCount(0)
  await expect(layer).toHaveCSS('left', '100px')
  await expect(layer).toHaveCSS('top', '105px')
  await expect(frame.locator('[data-layer=other]')).toHaveCSS('left', '625px')
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('pointer bursts preview one position per frame and release commits the final point', async ({ page }) => {
  const point = await points(page)
  const stage = page.locator('.stage')
  const frame = await (await stage.locator('iframe').elementHandle())!.contentFrame()
  const layer = frame!.locator('[data-layer=box]')
  const original = await layer.elementHandle()
  await frame!.evaluate(() => {
    const requests: string[] = []
    Object.assign(window, { requests })
    window.addEventListener('message', ({ data }) => {
      if (data.kind === 'call' && data.method === 'place') requests.push('preview')
      if (data.kind === 'placement') requests.push('commit')
      if (data.kind === 'load') requests.push('load')
    })
  })
  const requests = () => frame!.evaluate(() => (window as unknown as { requests: string[] }).requests)
  await stage.evaluate(el => {
    el.addEventListener('pointerdown', event => { el.dataset.testPointer = String((event as PointerEvent).pointerId) }, { once: true })
  })
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await expect(page.locator('.canvas .box.chosen span')).toHaveText('box')

  const burst = (end?: readonly [number, number]) => stage.evaluate((el, { moves, end }) => {
    const pointerId = Number(el.dataset.testPointer)
    for (const [clientX, clientY] of moves) {
      el.dispatchEvent(new PointerEvent('pointermove', { pointerId, buttons: 1, clientX, clientY, altKey: true }))
    }
    if (end) {
      const [clientX, clientY] = end
      el.dispatchEvent(new PointerEvent('pointerup', { pointerId, clientX, clientY, altKey: true }))
    }
  }, { moves: [point(220, 170), point(235, 170), point(260, 180)], end })

  await burst()
  await expect.poll(requests).toEqual(['preview'])
  expect(await position(page)).toEqual({ x: 100, y: 105 })
  await burst(point(300, 155))
  await page.mouse.up()
  await expect.poll(requests).toEqual(['preview', 'preview', 'commit'])
  const moved = await position(page)
  expect(Math.abs(moved.x - 200)).toBeLessThanOrEqual(1)
  expect(moved.y).toBe(105)
  await expect(layer).toHaveCSS('left', `${moved.x}px`)
  expect(await original!.evaluate(el => el.isConnected)).toBe(true)
  await command(page, 'undo')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('raw input previews before pointermove and ignores a delayed older sample', async ({ page }) => {
  const point = await points(page)
  const stage = page.locator('.stage')
  const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
  await stage.evaluate(el => {
    el.addEventListener('pointerdown', event => { el.dataset.testPointer = String((event as PointerEvent).pointerId) }, { once: true })
  })
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await stage.evaluate((el, { older, latest }) => {
    const pointerId = Number(el.dataset.testPointer)
    const sample = (type: string, [clientX, clientY]: readonly number[]) =>
      new PointerEvent(type, { pointerId, buttons: 1, clientX, clientY, altKey: true })
    const stale = sample('pointermove', older)
    Object.defineProperty(stale, 'timeStamp', { value: performance.now() - 1 })
    el.dispatchEvent(sample('pointerrawupdate', latest))
    el.dispatchEvent(stale)
  }, { older: point(220, 155), latest: point(260, 155) })
  await expect(layer).toHaveCSS('left', /^(159|160|161)px$/)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(layer).toHaveCSS('left', '100px')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

for (const interrupt of ['Escape', 'Window blur']) test(interrupt + ' cancels a held drag and leaves the project history unchanged', async ({ page }) => {
  const point = await points(page)
  const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
  const measure = page.locator('.canvas .measure')
  const { canUndo, canRedo } = await command(page, 'get_state')
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.mouse.move(...point(270, 185))
  await expect(measure).toBeVisible()
  await expect(layer).not.toHaveCSS('left', '100px')
  if (interrupt === 'Escape') await page.keyboard.press('Escape')
  else await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')))
  await expect(measure).toHaveCount(0)
  await expect(layer).toHaveCSS('left', '100px')
  await page.mouse.move(...point(300, 205))
  await page.mouse.up()
  expect(await position(page)).toEqual({ x: 100, y: 105 })
  expect(await command(page, 'get_state')).toMatchObject({ canUndo, canRedo })
})

async function resizeRotated(page: Page, touch = false) {
  await command(page, 'update_layer', { scene: 'main', layer: 'box', changes: { rotate: 35, scale: 1.25 } })
  await command(page, 'select', { scene: 'main', layer: 'box' })
  const zoom = page.getByRole('button', { name: 'Acercar', exact: true })
  await zoom.click()
  await zoom.click()
  const anchor = page.locator('.canvas .box.chosen .nw')
  const handle = page.locator('.canvas .box.chosen .se')
  const center = async (locator: typeof anchor) => {
    const { x, y, width, height } = (await locator.boundingBox())!
    return { x: x + width / 2, y: y + height / 2 }
  }
  const origin = await center(anchor)
  const moving = await center(handle)
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [moving] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: moving.x + 45, y: moving.y + 30 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await page.mouse.move(moving.x, moving.y)
    await page.mouse.down()
    await page.mouse.move(moving.x + 45, moving.y + 30, { steps: 4 })
    await page.mouse.up()
  }
  const { scenes } = await command(page, 'get_document')
  expect(scenes[0].layers[0].width).toBeGreaterThan(200)
  expect(scenes[0].layers[0]).toMatchObject({ rotate: 35, scale: 1.25 })
  const result = await center(anchor)
  expect(Math.hypot(result.x - origin.x, result.y - origin.y)).toBeLessThan(0.1)
}

test('resizing a rotated layer at 150% keeps its opposite corner fixed', async ({ page }) => {
  await resizeRotated(page)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('resizing a rotated layer at 150% keeps its opposite corner fixed', async ({ page }) => {
    await resizeRotated(page, true)
  })

  test('Shift locks a touch drag to an axis and Alt releases the guide', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const point = await points(page)
    const touch = (type: 'touchStart' | 'touchMove', px: number, py: number, modifiers: number) => {
      const [x, y] = point(px, py)
      return cdp.send('Input.dispatchTouchEvent', { type, modifiers, touchPoints: [{ x, y }] })
    }
    const shift = 8
    const alt = 1
    // The left edge starts at 100. Snap to the document edge, then move off it.
    await touch('touchStart', 200, 155, shift)
    await touch('touchMove', 103, 165, shift)
    const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
    await expect(layer).toHaveCSS('left', '0px')
    await expect(page.locator('.canvas u.x')).toHaveCount(1)
    await touch('touchMove', 104, 165, shift | alt)
    await expect(layer).toHaveCSS('left', /^(3|4|5)px$/)
    await expect(page.locator('.canvas u')).toHaveCount(0)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', modifiers: shift | alt, touchPoints: [] })
    expect((await position(page)).y).toBe(105)
    await command(page, 'undo')
    expect(await position(page)).toEqual({ x: 100, y: 105 })
  })

  test('a second finger cannot move the layer and cancelling restores the preview without an edit', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const point = await points(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', fingers: [number, number, number][] = []) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map(([px, py, id]) => {
        const [x, y] = point(px, py)
        return { x, y, id }
      }) })
    const measure = page.locator('.canvas .measure')
    const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
    await touch('touchStart', [[200, 155, 1]])
    await touch('touchMove', [[240, 155, 1]])
    await expect(measure).toHaveText(/^1(39|40|41), 105/)
    const first = await measure.textContent()
    await touch('touchStart', [[240, 155, 1], [450, 255, 2]])
    await touch('touchMove', [[240, 155, 1], [500, 255, 2]])
    await expect(measure).toHaveText(first!)
    await touch('touchEnd')
    await expect(measure).toHaveCount(0)
    const moved = await position(page)
    expect(moved.x).toBeGreaterThanOrEqual(139)
    expect(moved.x).toBeLessThanOrEqual(141)

    await touch('touchStart', [[240, 155, 1]])
    await touch('touchMove', [[300, 215, 1]])
    await expect(measure).toBeVisible()
    await expect(layer).not.toHaveCSS('left', `${moved.x}px`)
    await touch('touchCancel')
    await expect(measure).toHaveCount(0)
    await expect(layer).toHaveCSS('left', `${moved.x}px`)
    expect(await position(page)).toEqual(moved)
    await command(page, 'undo')
    expect(await position(page)).toEqual({ x: 100, y: 105 })
  })
})

test.describe('mobile canvas at high zoom', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('swipes pan blank canvas and the hand can pan over a layer', async ({ page }) => {
    const zoom = page.getByRole('button', { name: 'Acercar', exact: true })
    for (let i = 0; i < 12; i++) await zoom.tap()
    const view = page.locator('.viewport')
    const point = await points(page)
    const cdp = await page.context().newCDPSession(page)
    const scroll = () => view.evaluate(el => [el.scrollLeft, el.scrollTop])
    const resetScroll = () => view.evaluate(el => el.scrollTo(0, 0))
    const hand = page.getByRole('button', { name: 'Desplazar el lienzo', exact: true })
    const chosen = page.locator('.canvas .box.chosen span')
    const swipe = async ([x, y]: readonly [number, number], dx: number, dy: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy, id: 1 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await command(page, 'select', { scene: 'main', layer: 'box' })
    await expect(chosen).toHaveText('box')
    await hand.tap()
    await expect(hand).toHaveAttribute('aria-pressed', 'true')
    await hand.press('Enter')
    expect(await scroll()).toEqual([0, 0])
    await swipe(point(140, 60), -85, -55)
    await expect.poll(scroll).toEqual([85, 55])
    await expect(chosen).toHaveText('box')

    await resetScroll()
    await hand.press('Enter')
    await expect(hand).toHaveAttribute('aria-pressed', 'true')
    await swipe(point(140, 145), -90, -70)
    await expect.poll(scroll).toEqual([90, 70])
    expect(await position(page)).toEqual({ x: 100, y: 105 })
    await expect(chosen).toHaveText('box')

    await resetScroll()
    await hand.press('Enter')
    await swipe(point(140, 145), 75, 0)
    await expect.poll(async () => (await position(page)).x).toBeGreaterThan(125)
    expect(await scroll()).toEqual([0, 0])
    await hand.press('Enter')
    await page.getByRole('button', { name: 'Ajustar al espacio', exact: true }).press('Enter')
    await expect(hand).toHaveCount(0)
    await zoom.press('Enter')
    await expect(hand).toHaveAttribute('aria-pressed', 'false')
  })
})

test('locked axes ignore nearby guides and a snapped position posts only once', async ({ page }) => {
  await command(page, 'add_layer', { scene: 'main', layer: {
    id: 'other', component: 'Box', x: 400, y: 108, width: 100, height: 80,
  } })
  const frame = await (await page.locator('.stage iframe').elementHandle())!.contentFrame()
  await frame!.evaluate(() => {
    Object.assign(window, { positions: 0 })
    window.addEventListener('message', ({ data }) => {
      if (data.kind === 'call' && data.method === 'place') (window as any).positions++
    })
  })
  const point = await points(page)
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.keyboard.down('Shift')
  await page.mouse.move(...point(297, 160))
  const layer = frame!.locator('[data-layer=box]')
  await expect(layer).toHaveCSS('left', '200px')
  await expect(layer).toHaveCSS('top', '105px')
  await expect(page.locator('.canvas u.x')).toHaveCount(1)
  await expect(page.locator('.canvas u.y')).toHaveCount(0)
  await page.mouse.move(...point(303, 160), { steps: 4 })
  await page.keyboard.down('Alt')
  await page.mouse.move(...point(304, 165))
  await expect(layer).toHaveCSS('left', /^(203|204|205)px$/)
  await expect(page.locator('.canvas u')).toHaveCount(0)
  await page.mouse.up()
  expect((await position(page)).y).toBe(105)
  expect(await frame!.evaluate(() => (window as any).positions)).toBe(2)
  await command(page, 'undo')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('selecting another layer cancels the current preview and its queued release', async ({ page }) => {
  await command(page, 'add_layer', { scene: 'main', layer: {
    id: 'other', component: 'Box', x: 600, y: 400, width: 100, height: 80,
  } })
  const point = await points(page)
  const layer = page.frameLocator('.stage iframe').locator('[data-layer=box]')
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await page.mouse.move(...point(270, 185))
  await expect(layer).not.toHaveCSS('left', '100px')
  await page.evaluate(() => {
    document.addEventListener('pointerup', () => {
      void (window as any).stageControl.execute('select', { scene: 'main', layer: 'other' })
    }, { capture: true, once: true })
  })
  await page.mouse.up()
  await expect(page.locator('.canvas .box.chosen span')).toHaveText('other')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
  await expect(layer).toHaveCSS('left', '100px')
  await command(page, 'undo')
  expect((await command(page, 'get_document')).scenes[0].layers).toHaveLength(1)
})

test('guides snap to the rendered edges of a scaled, rotated neighbor at half zoom', async ({ page }) => {
  await command(page, 'add_layer', { scene: 'main', layer: {
    id: 'other', component: 'Box', x: 450, y: 350, width: 100, height: 50, rotate: 90, scale: 1.5,
  } })
  const canvas = page.locator('.canvas')
  const iframe = page.locator('.stage iframe')
  const fit = (await canvas.boundingBox())!.width
  const zoom = page.getByRole('button', { name: 'Alejar', exact: true })
  await zoom.click()
  await zoom.click()
  // The canvas resizes synchronously but fitElement scales the iframe in a
  // ResizeObserver. Wait for both before converting document to client points.
  await expect.poll(async () => Math.abs((await iframe.boundingBox())!.width - fit / 2)).toBeLessThan(0.1)
  const point = await points(page)
  await page.mouse.move(...point(200, 155))
  await page.mouse.down()
  await expect(page.locator('.canvas .box.chosen span')).toHaveText('box')
  // The neighbor's projected left edge is 500 - 50 * 1.5 / 2 = 462.5.
  await page.mouse.move(...point(365, 155))
  await expect(page.locator('.canvas u.x')).toHaveCount(1)
  await page.mouse.up()
  expect([262, 263]).toContain((await position(page)).x)
})

async function delayHit(page: Page) {
  const point = await points(page)
  await page.mouse.move(...point(200, 155))
  await page.evaluate(() => {
    window.MessageChannel = class extends MessageChannel {
      constructor() {
        super()
        this.port1.addEventListener('message', event => {
          if (event.data?.layer !== 'box') return
          event.stopImmediatePropagation()
          Object.assign(window, { deliverHit: () => this.port1.dispatchEvent(new MessageEvent('message', { data: event.data })) })
        }, { once: true })
      }
    }
  })
  await page.mouse.down()
  await page.mouse.move(...point(260, 155))
  await page.mouse.up()
  await page.waitForFunction(() => 'deliverHit' in window, null, { timeout: 3000 })
  return async () => {
    await page.evaluate(() => (window as any).deliverHit())
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  }
}

test('a delayed hit cannot replace a newer selection or commit a released drag', async ({ page }) => {
  await command(page, 'add_layer', { scene: 'main', layer: {
    id: 'other', component: 'Box', x: 600, y: 400, width: 100, height: 80,
  } })
  await command(page, 'select', { scene: 'main' })
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=other]')).toBeAttached()
  const deliver = await delayHit(page)
  await command(page, 'select', { scene: 'main', layer: 'other' })
  await deliver()
  expect((await command(page, 'get_state')).selection.layer).toBe('other')
  expect(await position(page)).toEqual({ x: 100, y: 105 })
})

test('a delayed hit from an evicted scene instance cannot select its replacement', async ({ page }) => {
  await command(page, 'set_document', { document: {
    version: 1, width: 800, height: 600,
    components: { Box: { source: '<template><div style="background:red"></div></template>' } },
    scenes: [
      { id: 'main', duration: 5000, layers: [{ id: 'base', component: 'Box' }] },
      { id: 'alert', start: { signal: 'notify' }, overlap: 'stack', limit: 1, layers: [{ id: 'box', component: 'Box' }] },
    ],
    sequence: { scenes: ['main'] },
  } })
  await command(page, 'pause')
  await command(page, 'send_signal', { name: 'notify' })
  await command(page, 'select', { scene: 'main', layer: 'base' })
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=box]')).toBeAttached()
  const deliver = await delayHit(page)
  await command(page, 'send_signal', { name: 'notify' })
  await deliver()
  expect((await command(page, 'get_state')).selection).toMatchObject({ scene: 'main', layer: 'base' })
})

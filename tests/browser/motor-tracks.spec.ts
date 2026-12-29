import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import type { StageDocument } from '../../src/index.ts'

const call = (page: Page, name: string, args = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

async function start(page: Page) {
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  await call(page, 'seek', { time: 2700 })
  await call(page, 'select', { scene: 'engine', layer: 'motor' })
  await expect(page.locator('.objects [data-object=shell]')).toBeVisible()
}

test('the casing departure can move without shifting assembly, the camera or the layer', async ({ page }) => {
  const wasm: string[] = []
  page.on('request', req => { if (req.url().endsWith('.wasm')) wasm.push(req.url()) })
  await start(page)
  const doc = async (): Promise<StageDocument> => call(page, 'get_document')
  const before = await doc()
  const track = page.locator('[data-channel=shellOut]')
  await track.click()
  await expect(page.locator('.objects [data-object=shell]')).toHaveAttribute('aria-pressed', 'true')
  const startTime = page.getByRole('spinbutton', { name: 'Inicio del movimiento ms' })
  await expect(startTime).toHaveValue('2700')
  await startTime.fill('2900')
  await startTime.press('Enter')
  await expect(startTime).toHaveValue('2900')
  const changed = structuredClone(before)
  const shell = changed.scenes[0]!.layers[0]!.motions!.find(m => m.channel === 'shellOut')!
  shell.delay = 200
  expect(await doc()).toEqual(changed)
  await expect(track).toHaveAttribute('style', /left: 53\.70/)
  await call(page, 'undo')
  expect(await doc()).toEqual(before)
  await call(page, 'redo')
  expect(await doc()).toEqual(changed)
  await expect(startTime).toHaveValue('2900')
  await call(page, 'set_playback_range', { start: 2800, end: 3300 })
  await call(page, 'play')
  await expect.poll(async () => (await call(page, 'get_state')).state.time).toBeGreaterThan(2899)
  await call(page, 'pause')
  expect((await call(page, 'get_state')).state.time).toBeLessThan(3300)
  expect(await doc()).toEqual(changed)
  expect(wasm).toEqual([])
})

test('all thirty vane offsets follow their actual first, last and center stagger', async ({ page }) => {
  await start(page)
  await page.locator('[data-channel=ventsIn]').click()
  const starts = page.locator('.stagger-tick')
  await expect(starts).toHaveCount(30)
  const values = () => starts.evaluateAll(items => items.map(el => Number((el as HTMLElement).title.match(/([\d.]+) ms/)![1])))
  const order = page.getByRole('combobox', { name: 'Empezar por' })
  const first = Array.from({ length: 30 }, (_, i) => 1200 + 30 * i)
  expect(await values()).toEqual(first)
  await order.selectOption('last')
  await expect.poll(values).toEqual([...first].reverse())
  await order.selectOption('center')
  await expect.poll(values).toEqual(first.map(time => 1200 + Math.abs(2 * (time - 1200) - 870)))
  await expect(page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')).toHaveCount(1)
})

test('retiming the shell survives reload and only changes late frames in offline Motor', async ({ page }, info) => {
  await start(page)
  const save = async (name: string) => {
    const pending = page.waitForEvent('download')
    await call(page, 'export_html')
    const file = info.outputPath(name + '.html')
    await (await pending).saveAs(file)
    return pathToFileURL(file).href
  }
  const original = await save('original')
  await call(page, 'update_motion', { scene: 'engine', layer: 'motor', index: 4, changes: { delay: 200 } })
  await expect(page.getByText('Guardado en este navegador', { exact: true })).toBeVisible()
  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  expect((await call(page, 'get_document')).scenes[0].layers[0].motions[4]).toMatchObject({ channel: 'shellOut', delay: 200 })
  const edited = await save('edited')
  await page.context().setOffline(true)
  const frames = async (url: string) => {
    await page.goto(url)
    await page.waitForFunction(() => 'stage' in window)
    const at = async (time: number) => {
      await page.evaluate(ms => { const s = (window as any).stage; s.pause(); s.seek(ms) }, time)
      await page.waitForFunction(ms => (window as any).stage.state.time === ms, time)
      return page.screenshot()
    }
    const exit = await at(3100)
    const assembly = await at(1500)
    expect((await at(3100)).equals(exit)).toBe(true)
    return { exit, assembly }
  }
  const a = await frames(original), b = await frames(edited)
  expect(a.assembly.equals(b.assembly)).toBe(true)
  expect(a.exit.equals(b.exit)).toBe(false)
})

test('selecting a channel before its layer resolves the target once the object tree arrives', async ({ page }) => {
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'pause')
  await call(page, 'seek', { time: 2700 })
  await call(page, 'select', { scene: 'engine' })
  await call(page, 'select', { scene: 'engine', layer: 'motor', motion: 4 })
  await expect(page.locator('.objects [data-object=shell]')).toHaveAttribute('aria-pressed', 'true')
  expect((await call(page, 'get_state')).selection.object).toBe('shell')
})

test('object rows collapse without reindexing shared tracks or losing the selected part', async ({ page }) => {
  await start(page)
  await call(page, 'seek', { time: 4717 })
  const lens = page.locator('.objects [data-object=lens]')
  await lens.click()
  const cartridges = page.locator('.group-name[data-target=core]')
  await expect(cartridges).toContainText('Lente')
  const out = page.locator('[data-channel=modulesOut]')
  await cartridges.click()
  await expect(out).toBeHidden()
  const shell = page.locator('[data-channel=shellOut]')
  await expect(shell).toBeVisible()
  await cartridges.press('Enter')
  const label = page.locator('.target-name[data-motion-index="6"]')
  await label.click()
  await expect(out).toHaveClass(/selected/)
  await expect(lens).toHaveAttribute('aria-pressed', 'true')
  expect((await call(page, 'get_state')).selection).toMatchObject({ layer: 'motor', object: 'lens', motion: 6 })
  const aligned = async () => page.locator('.timeline').evaluate(root => {
    const y = (el: Element) => el.getBoundingClientRect().top
    const tracks = root.querySelectorAll('.track.chosen .motion')
    return [...root.querySelectorAll<HTMLElement>('[data-motion-index]')].every(row =>
      Math.abs(y(row) - y(tracks[Number(row.dataset.motionIndex)]!)) <= 1)
      && Math.abs(y(root.querySelector('.lane-labels code')!) - y(root.querySelector('.lane')!)) < 6
  })
  await expect.poll(aligned).toBe(true)
  await page.locator('.group-name[data-target=shell]').click()
  await page.setViewportSize({ width: 1100, height: 720 })
  await page.locator('.timeline').evaluate(el => { el.scrollTop = 120 })
  await expect.poll(aligned).toBe(true)
  // At 4717 the casing has already left the stage.
  await call(page, 'seek', { time: 2700 })
  await call(page, 'select', { scene: 'engine', layer: 'motor', motion: 4 })
  await expect(shell).toBeVisible()
  await expect(page.locator('.objects [data-object=shell]')).toHaveAttribute('aria-pressed', 'true')
})

test('the selected stagger member drives the lane, seek and graph without writing to history', async ({ page }) => {
  await start(page)
  const original = await call(page, 'get_document')
  await page.locator('[data-channel=ventsIn]').click()
  const member = page.getByRole('spinbutton', { name: 'Elemento del desfase' })
  await member.fill('30')
  await member.press('Enter')
  const first = page.locator('.diamond').first()
  await expect(first).toHaveAccessibleName(/2070 ms/)
  await expect(page.locator('.stagger-tick.current')).toHaveAttribute('title', /30 · 2070 ms/)
  await first.press('Enter')
  await expect.poll(async () => (await call(page, 'get_state')).state.time).toBe(2070)
  for (const [time, value] of [[2370, '0.5'], [2220, '0.25']] as const) {
    await call(page, 'seek', { time })
    await expect(page.locator('.keyframe-editor output')).toHaveText('Cabezal · ' + value)
  }
  expect(await call(page, 'get_document')).toEqual(original)
  expect((await call(page, 'get_state')).canUndo).toBe(false)
  const order = page.getByRole('combobox', { name: 'Empezar por' })
  await order.selectOption('last')
  await expect(first).toHaveAccessibleName(/1200 ms/)
  await order.selectOption('center')
  await expect(first).toHaveAccessibleName(/2070 ms/)
  await member.fill('15')
  await member.press('Enter')
  await expect(first).toHaveAccessibleName(/1230 ms/)
  await expect(page.locator('.keyframe-editor')).toHaveCount(0)
  await call(page, 'update_motion', { scene: 'engine', layer: 'motor', index: 3, changes: { elements: 1 } })
  await expect(member).toHaveCount(0)
  await expect(page.locator('.stagger-tick')).toHaveCount(1)
  await expect(first).toHaveAccessibleName(/1200 ms/)
})

test('the selected optical part opens its own offset in the shared cartridge channel', async ({ page }) => {
  await start(page)
  await call(page, 'seek', { time: 4717 })
  await page.locator('.objects [data-object=lens]').click()
  await page.locator('.target-name[data-motion-index="6"]').click()
  const member = page.getByRole('spinbutton', { name: 'Elemento del desfase' })
  await expect(member).toHaveValue('11')
  await expect(page.locator('.diamond').first()).toHaveAccessibleName(/4400 ms/)
  await member.fill('12')
  await member.press('Enter')
  await expect(page.locator('.diamond').first()).toHaveAccessibleName(/4570 ms/)
  await call(page, 'seek', { time: 2700 })
  await expect(page.locator('.objects [data-object=bezel]')).toHaveAttribute('aria-pressed', 'true')
})

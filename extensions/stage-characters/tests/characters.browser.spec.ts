import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function open(page: Page) {
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  await page.goto('/characters/')
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
  return problems
}
const joint = (page: Page) => page.getByRole('combobox', { name: 'Articulación' })
const angle = async (page: Page, name: string, axis = 'Adelante / atrás') => { await joint(page).selectOption(name); return Number(await page.getByRole('spinbutton', { name: axis }).inputValue()) }

test('a joint is posed by hand, undone and kept within its range', async ({ page }) => {
  const problems = await open(page)
  await joint(page).selectOption('foreR')
  const field = page.getByRole('spinbutton', { name: 'Adelante / atrás' })
  await field.fill('90'); await field.press('Enter')
  await expect(field).toHaveValue('90')
  await field.fill('300'); await field.press('Enter')
  await expect(field).toHaveValue('145')
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(field).toHaveValue('90')
  expect(problems).toEqual([])
})

test('dragging the hips down bends both knees with the feet in place', async ({ page }) => {
  const problems = await open(page)
  await joint(page).selectOption('root')
  await page.getByRole('button', { name: 'Mover con IK' }).click()
  const box = (await page.locator('main canvas').boundingBox())!
  // The camera looks at a height of 2.6, just above the hips. The vertical arrow starts there.
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y + 22)
  await page.mouse.down()
  await page.mouse.move(x, y + 72, { steps: 6 })
  await page.mouse.up()
  expect(await angle(page, 'shinR')).toBeLessThan(-20)
  expect(await angle(page, 'shinL')).toBeLessThan(-20)
  expect(problems).toEqual([])
})

test('every rig loads and R6 offers only the joints it has', async ({ page }) => {
  const problems = await open(page)
  for (const [body, count] of [['minecraft', 15], ['rigid', 7], ['R15', 15], ['R6', 7]] as const) {
    await page.getByLabel('Cuerpo').selectOption(body)
    await expect(joint(page).locator('option')).toHaveCount(count)
  }
  await page.getByLabel('Comparar en los cuatro rigs').check()
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
  expect(problems).toEqual([])
})

test('the exported project opens in Stage and repeats its frames after seeking', async ({ page }, info) => {
  const problems = await open(page)
  await page.getByLabel('Empezar desde un preset').selectOption('run')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar a Stage' }).click()
  const file = info.outputPath('run.stage.json')
  await (await download).saveAs(file)
  const project = JSON.parse(await readFile(file, 'utf8'))
  expect(project.scenes[0].duration).toBe(600)

  await page.route('**/control/events', route => route.fulfill({ status: 204, body: '' }))
  await page.goto('/characters/studio/')
  await page.getByLabel('Abrir un documento').setInputFiles(file)
  const frame = page.frameLocator('iframe').first()
  await expect(frame.locator('.characters')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
  await expect(frame.getByRole('alert')).toHaveCount(0)
  const picture = async (time: number) => {
    await page.evaluate(at => (window as any).stageControl.execute('seek', { scene: 'main', time: at }), time)
    return frame.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  }
  await page.evaluate(() => (window as any).stageControl.execute('pause', {}))
  const first = await picture(150)
  expect(await picture(420)).not.toBe(first)
  expect(await picture(150)).toBe(first)
  expect(problems).toEqual([])
})

test('default web route never requests the optional extension', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.goto('/')
  await expect(page.locator('.project')).toBeVisible()
  expect(requests.filter(url => new URL(url).pathname.startsWith('/characters/'))).toEqual([])
})

test('exported HTML opens with network denied', async ({ page, browser }, info) => {
  await open(page)
  await page.getByLabel('Empezar desde un preset').selectOption('run')
  const jsonDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar a Stage' }).click()
  const json = info.outputPath('portable.stage.json')
  await (await jsonDownload).saveAs(json)
  await page.route('**/control/events', route => route.fulfill({ status: 204, body: '' }))
  await page.goto('/characters/studio/')
  await page.getByLabel('Abrir un documento').setInputFiles(json)
  await expect(page.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy', 'false')
  const htmlDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const html = info.outputPath('portable.html')
  await (await htmlDownload).saveAs(html)
  const fresh = await browser.newPage()
  try {
    await fresh.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort())
    await fresh.goto(new URL('file://' + html).href)
    const frame = fresh.frameLocator('iframe').first()
    await expect(frame.locator('.characters')).toHaveAttribute('aria-busy', 'false')
    await expect(frame.getByRole('alert')).toHaveCount(0)
  } finally { await fresh.close() }
})

test('village story uses both rigs in Stage and scrubs to exact chapters', async ({ page }, info) => {
  const problems = await open(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Historia del pueblo' }).click()
  const file = info.outputPath('village.stage.json')
  await (await download).saveAs(file)
  // Static preview has no local control SSE server.
  await page.route('**/control/events', route => route.fulfill({ status: 204, body: '' }))
  await page.goto('/characters/studio/')
  await page.getByLabel('Abrir un documento').setInputFiles(file)
  const frame = page.frameLocator('iframe').first()
  await expect(frame.locator('.characters')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
  await page.evaluate(() => (window as any).stageControl.execute('pause', {}))
  const seek = async (time: number) => {
    await page.evaluate(at => (window as any).stageControl.execute('seek', { scene: 'main', time: at }), time)
    return frame.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  }
  const opening = await seek(0)
  await expect(frame.locator('.caption')).toContainText('menos yo')
  expect(await seek(22000)).not.toBe(opening)
  await expect(frame.locator('.caption')).toContainText('Un bloque')
  expect(await seek(0)).toBe(opening)
  await expect(frame.locator('.caption')).toContainText('menos yo')
  expect(problems).toEqual([])
})

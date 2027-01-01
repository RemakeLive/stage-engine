import { expect, test, trackCompiler, type Page } from './catalog.ts'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const stage = (page: Page) => page.frameLocator('.stage iframe')

async function open(page: Page, name: string) {
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => message.type() === 'error' && problems.push(message.text()))
  await page.goto(`/#${name}`)
  await expect(page.getByRole('button', { name: 'Exportar HTML' })).toBeEnabled({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible()
  return problems
}

async function scrub(page: Page, time: number) {
  await page.getByLabel('Tiempo', { exact: true }).evaluate((input: HTMLInputElement, value) => {
    input.value = String(value)
    input.dispatchEvent(new Event('input'))
  }, time)
}

test('an empty first launch needs no catalog or compiler; saved Vue reopens independently', async ({ page }) => {
  const binaries: string[] = []
  page.on('request', request => {
    if (request.url().endsWith('.wasm')) binaries.push(request.url())
  })
  const requests: string[] = []
  page.on('request', req => { if (req.url().includes('/stage-assets/')) requests.push(req.url()) })
  await page.goto('/')
  await page.waitForFunction(() => 'stageControl' in window)
  expect(requests).toEqual([])
  expect(binaries).toEqual([])
  await page.getByRole('button', { name: 'Explorar ejemplos' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Proyecto', exact: true })).toBeFocused()
  await page.getByRole('button', { name: /Onda Corta/ }).click()
  await expect(stage(page).locator('h1')).toHaveText('OndaCorta')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('pause')
    await execute('update_layer', { scene: 'name', layer: 'title', changes: { x: 95, props: { lines: ['Radio', 'Local'] } } })
    await execute('seek', { time: 700 })
  })
  await expect(stage(page).locator('h1')).toHaveText('RadioLocal')
  await page.waitForFunction(() => localStorage.getItem('stage-engine:document')?.includes('Radio'))
  requests.length = 0
  await page.reload()
  await expect(stage(page).locator('h1')).toHaveText('RadioLocal')
  await page.waitForFunction(() => 'stageControl' in window)
  expect(requests).toEqual([])
  expect(binaries).toHaveLength(4)

  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    const { source } = await execute('get_component', { id: 'station' })
    await execute('set_component', { id: 'station', source: source.replace('<h1', '<h1 data-edited="yes"') })
    await execute('seek', { time: 700 })
  })
  await expect(stage(page).locator('h1[data-edited=yes]')).toHaveText('RadioLocal')
})

test('text and scoped CSS survive reload; structural edits reuse the local compiler', async ({ page }) => {
  const binaries: string[] = []
  page.on('request', request => {
    if (request.url().endsWith('.wasm')) binaries.push(request.url())
  })
  await open(page, 'animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  const file = page.getByLabel('Archivo', { exact: true })
  const source = page.getByLabel('Código fuente')
  await file.selectOption('document.json')
  await source.fill((await source.inputValue()).replace('Onda Corta', 'Radio Local'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await file.selectOption('station')
  expect(binaries).toHaveLength(2)

  // A quick delete and replacement emits two inputs. The intermediate empty
  // header alone would require a structural compile.
  await source.evaluate((field: HTMLTextAreaElement) => {
    const original = field.value
    for (const value of ['', 'Señal local']) {
      field.value = original.replace('RADIO FM', value).replace('82px', '95px')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(stage(page).locator('header')).toContainText('Señal local')
  await expect(stage(page).locator('header')).toHaveCSS('top', '95px')
  await page.waitForFunction(() => localStorage.getItem('stage-engine:document')?.includes('Señal local'))
  await page.reload()
  await expect(stage(page).locator('header')).toContainText('Señal local')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await file.selectOption('station')
  expect(binaries).toHaveLength(4)

  await source.fill((await source.inputValue()).replace('<h1', '<h1 data-warmed="yes"'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(stage(page).locator('h1[data-warmed=yes]')).toHaveText('OndaCorta')
  expect(binaries).toHaveLength(4)
})

test('Apply retries a failed compiler warmup', async ({ page }) => {
  const attempts: string[] = []
  await trackCompiler(page)
  await open(page, 'animation')
  await page.evaluate(() => (window as any).compilerWorker.dispatchEvent(new Event('error')))
  await page.route('**/worker-*.js', route => {
    attempts.push(route.request().url())
    return attempts.length === 1 ? route.abort() : route.continue()
  })
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const source = page.getByLabel('Código fuente')
  await source.fill((await source.inputValue()).replace('<h1', '<h1 data-retry="yes"'))
  await expect.poll(() => attempts.length).toBe(1)
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(stage(page).locator('h1[data-retry=yes]')).toHaveText('OndaCorta')
  expect(attempts).toHaveLength(2)
})

test('an animation can be paused and scrubbed to the same frame', async ({ page }) => {
  const problems = await open(page, 'animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await scrub(page, 1700)
  await expect(stage(page).locator('circle')).toHaveCount(4)
  await scrub(page, 10000)
  await expect(stage(page).locator('h1')).toHaveText('98.7')
  const first = await page.locator('.stage').screenshot()
  await scrub(page, 700)
  await expect(stage(page).locator('h1')).toHaveText('OndaCorta')
  await scrub(page, 10000)
  await expect(stage(page).locator('h1')).toHaveText('98.7')
  expect((await page.locator('.stage').screenshot()).equals(first)).toBe(true)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(problems).toEqual([])
})

test('an overlay queues, combines and closes scenes', async ({ page }) => {
  const problems = await open(page, 'overlay')
  await expect(stage(page).locator('[data-scene]')).toHaveCount(1)
  await expect(stage(page).locator('strong')).toHaveText(['2', '1', '684'])
  await page.getByRole('button', { name: 'Enviar follow' }).click()
  await page.getByRole('button', { name: 'Enviar follow' }).click()
  await expect(stage(page).locator('h2')).toHaveText('Valeria Quispe')
  await expect(page.getByText('1 en cola')).toBeVisible()
  await page.getByRole('button', { name: 'Enviar chat' }).click()
  await expect(stage(page).locator('[data-scene]')).toHaveCount(3)
  // The most recent scene covers the others, whatever the order of their layers.
  await page.getByRole('button', { name: 'Enviar goal' }).click()
  await expect(stage(page).locator('h1')).toBeVisible()
  await expect.poll(() => page.frames()[1]!.evaluate(() => {
    document.querySelectorAll<HTMLElement>('body *').forEach(element => { element.style.pointerEvents = 'auto' })
    return document.elementFromPoint(960, 1040)?.closest('[data-scene]')?.getAttribute('data-scene')
  })).toBe('stinger')
  await page.getByRole('tab', { name: 'Señales' }).click()
  await page.getByRole('button', { name: 'Cerrar todo' }).click()
  await expect(stage(page).locator('[data-scene]')).toHaveCount(0)
  expect(problems).toEqual([])
})

test('a presentation advances by steps and keyboard', async ({ page }) => {
  const problems = await open(page, 'presentation')
  for (let i = 0; i < 3; i++) await page.locator('body').press('ArrowRight')
  await expect(page.getByText('Paso 0 de 4')).toBeVisible()
  const stop = (n: number) => stage(page).locator('section h3').nth(n)
  await expect(stop(0)).toHaveCSS('opacity', '0')
  await page.locator('body').press('ArrowRight')
  await expect(stop(0)).toHaveCSS('opacity', '1')
  await expect(stop(1)).toHaveCSS('opacity', '0')
  for (let i = 0; i < 4; i++) await page.locator('body').press('ArrowRight')
  await expect(stage(page).locator('figcaption')).toHaveText('Miles de viajes diarios previstos')
  await page.locator('body').press('ArrowLeft')
  await expect(page.getByText('Paso 4 de 4')).toBeVisible()
  expect(problems).toEqual([])
})

test('the frame is isolated and recovers from a compile error', async ({ page }) => {
  await open(page, 'presentation')
  await expect(page.locator('.stage iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  const frame = page.frames()[1]!
  expect(await frame.evaluate(() => { try { return !!parent.document } catch { return false } })).toBe(false)
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('cover')
  const source = page.getByLabel('Código fuente')
  const original = await source.inputValue()
  await source.fill('<template><b></template>')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByRole('alert')).toContainText('cover:')
  await expect(stage(page).locator('h1')).toHaveText('La línea que cruza el río')
  await source.fill(original.replace('{{ title }}', '{{ title }}!'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(stage(page).locator('h1')).toHaveText('La línea que cruza el río!')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the exported file plays offline without compilers', async ({ page, context }, info) => {
  const problems = await open(page, 'nadir')
  await expect(stage(page).locator('[data-layer]')).toHaveCount(11)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const file = info.outputPath('nadir.html')
  await (await download).saveAs(file)
  expect(await readFile(file, 'utf8')).not.toContain('defineProps(')
  await context.setOffline(true)
  const offline = await context.newPage()
  const requests: string[] = []
  offline.on('request', request => requests.push(request.url()))
  offline.on('pageerror', error => problems.push(error.message))
  await offline.goto(`${pathToFileURL(file)}#demo`)
  await expect(offline.frameLocator('iframe').locator('.person')).toHaveText('Luna')
  await expect(offline.frameLocator('iframe').locator('[data-layer]')).toHaveCount(12)
  expect(requests.filter(url => url.startsWith('http'))).toEqual([])
  expect(problems).toEqual([])
})

test('the CLI builds the JSON saved by NADIR and both Anime.js scenes work offline', async ({ page, context }, info) => {
  const problems = await open(page, 'nadir')
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Guardar como JSON' }).click()
  const project = info.outputPath('stage.json')
  const html = info.outputPath('nadir.html')
  await (await download).saveAs(project)
  await promisify(execFile)(process.execPath, ['--experimental-strip-types', 'src/cli.ts', 'build', project, html])

  await context.setOffline(true)
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.goto(pathToFileURL(html).href)
  const frame = page.frameLocator('iframe')
  await page.waitForFunction(() => 'stage' in window)
  await expect(frame.locator('.thread')).toHaveCount(31)
  await expect(frame.locator('.thread').first()).not.toHaveCSS('transform', 'none')
  await page.evaluate(() => dispatchEvent(new CustomEvent('stage:signal', { detail: { name: 'gift', data: { name: 'Luna', gift: 'Rosa' } } })))
  await expect(frame.locator('.person')).toHaveText('Luna')
  await expect(frame.locator('.reward')).toHaveCSS('opacity', '1')
  expect(requests.filter(url => url.startsWith('http'))).toEqual([])
  expect(problems).toEqual([])
})

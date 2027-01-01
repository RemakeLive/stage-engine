// Exercise the production Pages build against a Stage Assets dist/api directory.
// All gallery payloads come from that build, including the editable Vue sources.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const root = process.argv[2]
assert(root, 'Usage: node scripts/check-catalog.mjs <stage-assets/dist/api>')
const alternate = process.argv.includes('--alternate-viewports')
const out = alternate ? 'test-results/catalog-alternate/' : 'test-results/catalog/'
mkdirSync(out, { recursive: true })
const api = 'https://remakelive.github.io/stage-assets/api/'
const read = (path) => {
  assert(/^v[12]\/[a-zA-Z0-9-]+\.(bin|json|jpg|webp)$/.test(path), path)
  return readFileSync(join(root, path))
}
const index = JSON.parse(read('v2/projects.json'))
assert.equal(index.version, 2)
// New examples may have their own interactions. Keep this regression focused
// on the original nine deep links and test discovery separately below.
const legacy = 'engine impact music animation overlay presentation webgl yoru nadir'.split(' ')
const projects = legacy.map((id) => {
  const item = index.projects.find((entry) => entry.id === id && entry.editor === 'stage-2d')
  assert(item, 'Missing historical URL #' + id)
  return item
})

function payload(item) {
  const bytes = read('v2/' + item.file)
  assert.equal(bytes.length, item.bytes)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256)
  const json = gunzipSync(bytes, { maxOutputLength: item.jsonBytes })
  assert.equal(json.length, item.jsonBytes)
  return JSON.parse(json)
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const control = (page, name, args = {}) =>
  page.evaluate(([name, args]) => window.stageControl.execute(name, args), [name, args])
const ready = async (page) => {
  await page.waitForFunction(() => 'stageControl' in window)
  await page.locator('main[aria-busy=false]').waitFor({ state: 'attached' })
}

const server = await preview({
  configFile: false,
  appType: 'mpa',
  base: '/stage-engine/',
  build: { outDir: 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  for (const item of projects) await exercise(item, (item.id === 'animation') !== alternate)
  await blocks()
  await recovery()
} finally {
  await browser?.close()
  await server.close()
}

async function session(mobile = false) {
  const ctx = await browser.newContext({
    locale: mobile ? 'es-ES' : 'en-US',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  ctx.setDefaultTimeout(45000)
  const downloads = [],
    errors = []
  ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  await ctx.route(/^https:/, async (route) => {
    const req = route.request()
    const url = req.url()
    const headers = await req.allHeaders()
    if (!url.startsWith(api) || req.method() !== 'GET' || headers.authorization || headers.cookie) {
      errors.push('Unexpected request ' + url)
      return route.abort()
    }
    const path = url.slice(api.length)
    if (path.endsWith('.bin')) downloads.push(path)
    const contentType = path.endsWith('.jpg')
      ? 'image/jpeg'
      : path.endsWith('.webp')
        ? 'image/webp'
        : path.endsWith('.json')
          ? 'application/json'
          : 'application/octet-stream'
    await route.fulfill({ body: read(path), headers: { 'access-control-allow-origin': '*' }, contentType })
  })
  return { ctx, downloads, errors }
}

async function download(page, label, file) {
  const event = page.waitForEvent('download')
  await button(page, label).click()
  await (await event).saveAs(file)
}

async function exercise(item, mobile) {
  const { id } = item
  const { document: original, samples } = payload(item)
  const scene = original.scenes[0]
  const component = scene.layers[0].component
  const { ctx, downloads, errors } = await session(mobile)
  const label = (en, es) => (mobile ? es : en)
  const page = await ctx.newPage()
  console.log('#' + id, item.bytes, 'bytes')
  await page.goto(base + '#' + id)
  await ready(page)
  await page.locator('.stage iframe[sandbox="allow-scripts"]').waitFor()
  await page.waitForFunction(async () => {
    const { state } = await window.stageControl.execute('get_state')
    return state?.active.some((row) => row.time > 0)
  })
  await button(page, label('Pause', 'Pausar')).click()
  await control(page, 'seek', { scene: scene.id, time: 750 })
  const { state } = await control(page, 'get_state')
  assert(state.active.some((row) => row.scene === scene.id && row.time === 750))
  assert.deepEqual(downloads, ['v2/' + item.file])
  assert.equal(await page.locator('input.name').inputValue(), original.name)
  assert.equal(await page.locator('.triggers button').count(), samples.length)
  const stage = page.frameLocator('.stage iframe')
  await stage.locator('[aria-busy=true]').first().waitFor({ state: 'hidden' })
  assert.equal(await stage.getByRole('alert').count(), 0)
  await page.screenshot({ path: out + id + '-open.png' })

  // Mark a real SFC root and require the change to appear in both isolated players.
  if (mobile) await button(page.locator('.places'), 'Editar').click()
  await page.getByRole('tab', { name: label('Code', 'Código'), exact: true }).click()
  await page.locator('.code select').selectOption(component)
  const field = page.locator('.code textarea')
  const source = await field.inputValue()
  assert(source === original.components[component].source, 'The editor must expose the original Vue source')
  const marker = 'data-catalog-edit'
  const changed = source.replace(/<template>\s*<[\w-]+/, '$& ' + marker + '="verified"')
  assert(changed !== source)
  await field.fill(changed)
  await button(page, label('Apply', 'Aplicar')).click()
  if (mobile) await button(page.locator('.places'), 'Lienzo').click()
  const probe = '[' + marker + '="verified"]'
  await page.frameLocator('.stage iframe').locator(probe).first().waitFor({ state: 'attached' })
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.equal(page.url(), base)
  await button(page, label('Project', 'Proyecto')).click()
  const saved = out + id + '.stage.json'
  await download(page, label('Save as JSON', 'Guardar como JSON'), saved)
  const expected = structuredClone(original)
  expected.components[component].source = changed
  if (samples.length) expected.samples = samples
  // Include controls, fonts, all sound data and sample signals in the comparison.
  assert(isDeepStrictEqual(JSON.parse(readFileSync(saved)), expected), 'Unexpected JSON changes in ' + id)
  assert.deepEqual(errors, [])
  await ctx.close()

  // A clean browser cannot get the scene from storage or a previous compile.
  const fresh = await session(mobile)
  const reopened = await fresh.ctx.newPage()
  await reopened.goto(base)
  await ready(reopened)
  await button(reopened, label('Project', 'Proyecto')).click()
  const chooser = reopened.waitForEvent('filechooser')
  await button(reopened, label('Open a JSON file', 'Abrir un archivo JSON')).click()
  await (await chooser).setFiles(saved)
  await reopened.frameLocator('.stage iframe').locator(probe).first().waitFor({ state: 'attached' })
  // The player can paint the new component before Studio finishes restoring
  // the document's sample signals and clears its busy state.
  await ready(reopened)
  assert.equal(await reopened.locator('.triggers button').count(), samples.length)
  const path = out + id + '.html'
  await download(reopened, label('Export HTML', 'Exportar HTML'), path)
  assert.deepEqual(fresh.downloads, [])
  await reopened.close()
  await fresh.ctx.setOffline(true)
  const offline = await fresh.ctx.newPage()
  const requests = []
  offline.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url())
  })
  await offline.goto(pathToFileURL(path).href)
  const frame = offline.frameLocator('iframe[sandbox="allow-scripts"]')
  await frame.locator(probe).first().waitFor({ state: 'attached' })
  await offline.waitForFunction(() => window.stage?.state.active.some((row) => row.time > 0))
  await offline.evaluate(
    (id) => {
      window.stage.pause()
      window.stage.seek(750, id)
    },
    original.sequence ? undefined : scene.id,
  )
  await offline.waitForFunction(
    (id) => window.stage.state.active.some((row) => row.scene === id && row.time === 750),
    scene.id,
  )
  await offline.evaluate(() => window.stage.whenRendered())
  await frame.locator('[aria-busy=true]').first().waitFor({ state: 'hidden' })
  await offline.screenshot({ path: out + id + '-offline.png' })
  assert.deepEqual(requests, [])
  assert.deepEqual(fresh.errors, [])
  assert.equal(await frame.getByRole('alert').count(), 0)
  console.log(id, Object.keys(original.components).length, 'sources,', statSync(path).size, 'offline bytes')
  await fresh.ctx.close()
}

async function blocks() {
  const { ctx, downloads, errors } = await session()
  const page = await ctx.newPage()
  await page.goto(base)
  await ready(page)
  assert(index.blocks.length >= 15)
  const all = new Map(index.projects.map(row => [row.id, row]))
  if (index.tours) {
    for (const row of JSON.parse(read('v2/' + index.tours)).projects) all.set(row.id, row)
  }
  assert.deepEqual((await control(page, 'list_catalog')).projects, [...all.values()])
  assert.deepEqual((await control(page, 'get_document')).components, [])
  await page.getByRole('tab', { name: 'Library', exact: true }).click()
  await page
    .locator('.library .cards button')
    .nth(index.blocks.length - 1)
    .waitFor({ state: 'attached' })
  assert.deepEqual(downloads, [])
  for (const item of index.blocks) {
    await control(page, 'add_block', { block: item.id })
    const { source } = await control(page, 'get_component', { id: item.id })
    assert(source === payload(item).block.source, 'Wrong source for ' + item.id)
  }
  assert.deepEqual(
    downloads,
    index.blocks.map((item) => 'v2/' + item.file),
  )
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log(index.blocks.length, 'blocks loaded on demand')
}

// An unpublished ID exercises discovery independently of any historical alias.
// Cancel a stalled request, reject a valid gzip with the wrong digest, then retry.
async function recovery() {
  const { ctx, errors } = await session()
  const page = await ctx.newPage()
  const original = projects.find((p) => p.id === 'animation')
  const id = 'field-station'
  const item = {
    ...original,
    id,
    title: { en: 'Field station', es: 'Estación de campo' },
    thumbnail: id + '.jpg',
    file: id + '-' + original.sha256 + '.bin',
  }
  const headers = { 'access-control-allow-origin': '*' }
  await page.route(api + 'v2/projects.json', (route) =>
    route.fulfill({ headers, json: { ...index, projects: [item] } }),
  )
  await page.route(api + 'v2/' + item.thumbnail, (route) =>
    route.fulfill({ headers, contentType: 'image/jpeg', body: read('v2/' + original.thumbnail) }),
  )
  let release,
    attempts = 0
  const pending = new Promise((resolve) => {
    release = resolve
  })
  await page.route(api + 'v2/' + item.file, async (route) => {
    attempts++
    if (attempts === 1) {
      await pending
      return route.abort().catch(() => {})
    }
    const bytes = read('v2/' + original.file)
    if (attempts === 2) bytes[4] ^= 1 // gzip mtime. The scene data still decompresses.
    await route.fulfill({ headers, body: bytes })
  })
  await page.goto(base)
  await ready(page)
  const title = page.locator('input.name')
  await title.fill('My current work')
  await title.press('Tab')
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('stage-engine:document'))?.name === 'My current work',
  )
  await page.route(api + 'v2/projects.json', (route) => route.abort(), { times: 1 })
  await page.goto(base + '?test=network#' + id)
  await ready(page)
  await button(page, 'Retry').waitFor()
  assert.equal(await title.inputValue(), 'My current work')
  const choose = async () => {
    await button(page, 'Project').click()
    await page.locator('.examples button').filter({ hasText: item.title.en }).press('Enter')
  }
  assert.equal(attempts, 0)
  try {
    const requested = page.waitForRequest(api + 'v2/' + item.file)
    await choose()
    await requested
    await page.getByRole('progressbar').waitFor()
    await button(page, 'Cancel').click()
    await ready(page)
    assert.equal(await title.inputValue(), 'My current work')
  } finally {
    release()
  }
  await choose()
  await button(page, 'Retry').waitFor()
  assert.equal(await title.inputValue(), 'My current work')
  await button(page, 'Retry').click()
  await page.waitForURL(base + '?test=network#' + id)
  await ready(page)
  assert.equal(await title.inputValue(), payload(original).document.name)
  assert.equal(attempts, 3)
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('stage-engine:document')).name),
    'My current work',
  )
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('New project ID, cancellation and integrity recovery passed')
}

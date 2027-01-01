// Pass the producer's full dist directory, including assets/ and api/.
// Only the public publisher requests are served from disk.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
import { chromium, expect } from '@playwright/test'

const root = process.argv[2]
assert(root, 'Usage: node scripts/check-tours.mjs <stage-assets/dist> [ids...]')
const read = file => readFileSync(join(root, file))
const { projects: tours, sequences = [] } = JSON.parse(read('api/v2/tours.json'))
const { projects: original } = JSON.parse(read('api/v2/projects.json'))
const { projects: source } = JSON.parse(read('assets/catalog.json'))
assert.deepEqual(tours.flatMap(p => p.tour ? [p.tour.id] : []).sort(), source.map(p => p.id).sort())
const ids = [...new Set([...original, ...tours, ...sequences].map(p => p.id))].sort()
const out = 'test-results/studio-tours/'
mkdirSync(out, { recursive: true })
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: process.env.STUDIO_BUILD || 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
const prefix = 'https://remakelive.github.io/stage-assets/'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const chosen = process.argv.slice(3)
const failures = []
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  for (const [i, row] of tours.entries()) {
    if (chosen.length && !chosen.includes(row.id)) continue
    const start = Date.now()
    try {
      await testTour(row, i % 4 === 2, i === 0)
      console.log(row.id, 'OK', Math.round((Date.now() - start) / 1000), 's')
    } catch (error) {
      failures.push(row.id)
      console.error(row.id, String(error).slice(0, 550), error.stack?.split('\n').slice(-3))
    }
  }
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  await server.close()
}

async function testTour(item, mobile, reload) {
  const ctx = await browser.newContext({
    locale: 'en-US', viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile, hasTouch: mobile,
  })
  const errors = [], files = []
  ctx.on('page', page => page.on('pageerror', error => errors.push(error.message)))
  const page = await ctx.newPage()
  const target = out + item.id
  page.setDefaultTimeout(60000)
  await page.route('https://**/*', async route => {
    const url = route.request().url()
    const file = url.slice(prefix.length)
    if (!url.startsWith(prefix) || !/^(api\/v[12]|assets)\/[a-zA-Z0-9-]+\.(glb|bin|jpg|webp|json|mp3)$/.test(file)) {
      errors.push(url)
      return route.abort()
    }
    if (/\.(bin|glb|mp3)$/.test(file)) files.push(file)
    await route.fulfill({ body: read(file), headers: { 'access-control-allow-origin': '*' } })
  })
  try {
    await page.goto(base)
    await button(page, 'Project').click()
    const rows = page.locator('#project-menu [data-project]')
    await expect(rows).toHaveCount(ids.length)
    assert.deepEqual((await rows.evaluateAll(nodes => nodes.map(el => el.dataset.project))).sort(), ids)
    assert(await rows.evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth)))
    assert.deepEqual(files, [])
    await page.getByRole('searchbox').fill(item.tour?.id ?? item.id)
    const choice = page.locator('[data-project="' + item.id + '"]')
    if (mobile) await choice.tap()
    else await choice.press('Enter')
    await page.locator('.native-surface').waitFor()
    assert.equal(ctx.pages().length, 1)
    assert.equal(page.url(), base + '#' + item.id)
    assert.equal(files.filter(path => path.endsWith('.bin')).length, 1)
    assert(files[0].endsWith(item.file))
    assert.equal(files.slice(1).reduce((sum, path) => sum + read(path).length, 0), item.assetBytes ?? item.audio?.bytes ?? 0)
    await page.waitForFunction(() => !document.querySelector('.native-inspector input.title')?.disabled)
    await page.locator('.timeline .seekable input').fill('1500')
    await page.waitForFunction(() => document.querySelector('.view-label')?.textContent.includes('1.50'))
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.native-surface')
      const sample = document.createElement('canvas').getContext('2d')
      sample.drawImage(canvas, 0, 0, 1, 1)
      return sample.getImageData(0, 0, 1, 1).data[3] === 255
    })
    await page.screenshot({ path: target + '.png' })
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    if (mobile) await page.locator('.places button').last().tap()
    const name = page.getByLabel('Object name', { exact: true })
    const edit = 'Visit ' + item.id
    const first = await name.inputValue()
    await name.fill(edit)
    await name.press('Enter')
    await page.waitForFunction(edit => {
      const value = localStorage.getItem('stage-engine:document')
      return !location.hash && value && (value.startsWith('stage:idb:') ||
        JSON.parse(value).scenes[0].layers[0].props.objects[0].name === edit)
    }, edit)
    await button(page, 'Undo').click()
    await expect(name).toHaveValue(first, { timeout: 30000 })
    await button(page, 'Redo').click()
    await expect(name).toHaveValue(edit, { timeout: 30000 })
    if (mobile) await page.locator('.places button').nth(1).tap()
    await button(page, '2D').click()
    await expect(page.locator('.timeline .seekable input')).toHaveValue('1500')
    await button(page, '3D').click()
    await expect(page.locator('.view-label')).toContainText('1.50')
    const save = async (label, file) => {
      const download = page.waitForEvent('download')
      await button(page, label).click()
      await (await download).saveAs(file)
    }
    await button(page, 'Project').click()
    await save('Save as JSON', target + '.json')
    const saved = JSON.parse(readFileSync(target + '.json'))
    if (item.audio) {
      const mp3 = read('api/v2/' + item.audio.file)
      assert.equal(saved.scenes[0].audio[0].src, 'data:audio/mpeg;base64,' + mp3.toString('base64'))
    }
    const props = saved.scenes[0].layers[0].props
    assert.equal(props.objects[0].name, edit)
    if (item.outdoors) assert.deepEqual(props.atmosphere.outdoors, item.outdoors)
    if (item.tour) {
      const original = JSON.parse(read('assets/' + source.find(p => p.id === item.tour.id).file))
      const expected = original.scenes[0].layers[0].props
      if (item.outdoors) (expected.atmosphere ??= {}).outdoors = item.outdoors
      expected.background = original.background
      expected.objects[0].name = edit
      for (const shot of expected.shots) shot.fov ??= 32
      assert.deepEqual(saved.credits, original.credits)
      assert.equal(saved.scenes[0].layers[0].name, original.scenes[0].layers[0].name)
      assert.deepEqual(Object.keys(props).sort(), Object.keys(expected).sort())
      for (const field of Object.keys(expected)) {
        assert.equal(JSON.stringify(props[field]) === JSON.stringify(expected[field]) ||
          JSON.stringify(sort(props[field])) === JSON.stringify(sort(expected[field])), true, field)
      }
    }
    if (reload) {
      await page.reload()
      await page.locator('main[aria-busy=false]').waitFor()
      await button(page, '3D').click()
      await expect(name).toHaveValue(edit, { timeout: 30000 })
    }
    await button(page, 'Project').click()
    await button(page, 'New document').click()
    await page.getByLabel('Open a document').setInputFiles(target + '.json')
    await page.locator('.native-surface').waitFor()
    await expect(name).toHaveValue(edit, { timeout: 30000 })
    await save('Export HTML', target + '.html')
    assert.deepEqual(errors, [])
  } catch (error) {
    console.error('UI', errors.slice(0, 3), await page.locator('[role=alert],.notice').allTextContents().catch(() => []))
    throw error
  } finally {
    await ctx.close()
  }
  const offline = await browser.newPage({ offline: true, viewport: { width: 720, height: 405 } })
  try {
    offline.on('pageerror', error => errors.push(error.message))
    offline.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()) })
    await offline.goto(pathToFileURL(target + '.html').href)
    await offline.waitForFunction(() => !!window.stage)
    await offline.evaluate(async () => {
      window.stage.pause()
      window.stage.seek(1500, 'main')
      await window.stage.whenRendered()
    })
    await expect(offline.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
    const frame = offline.frameLocator('iframe')
    await frame.locator('.characters[aria-busy=false] canvas').waitFor({ timeout: 60000 })
    assert.deepEqual(await frame.locator('[role=alert]').allTextContents(), [])
    assert.deepEqual(errors, [])
  } finally { await offline.close() }
}

function sort(value) {
  if (Array.isArray(value)) return value.map(sort)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, sort(value[k])]))
}

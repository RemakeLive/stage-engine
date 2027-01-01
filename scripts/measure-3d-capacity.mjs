// Run after assembling the 3D playground. One fresh browser context per size.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

await mkdir('test-results', { recursive: true })
const server = await preview({ configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: 'dist-playground' }, preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const sizes = process.argv.slice(2).map(Number)
try {
  for (const n of sizes.length ? sizes : [2048, 4096, 8192]) {
    assert(Number.isInteger(n) && n >= 2048 && n <= 81920)
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(300000)
    await page.route('https://**/*', route => route.abort())
    const button = name => page.getByRole('button', { name, exact: true })
    const snapshot = () => page.evaluate(() => window.stageControl.execute('get_document', { sources: true }))
    const layer = doc => doc.scenes[0].layers.find(row => row.component === 'Stage3D')
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/')
    await page.waitForFunction(() => window.stageControl)
    await button('Project').click()
    await button('New document').click()
    await button('3D').click()
    await page.locator('canvas.native-surface').waitFor()
    const doc = await snapshot()
    doc.name = 'Grid ' + n
    const objects = layer(doc).props.objects = Array.from({ length: n }, (_, i) => ({
      id: 'box' + i, kind: 'box', color: '#428dc2', scale: [.07,.07,.07],
      position: [(i % 96 - 48) / 12, .3, (Math.floor(i / 96) - 43) / 12],
    }))
    const data = Buffer.from(JSON.stringify(doc))
    const session = await page.context().newCDPSession(page)
    const heap = async () => {
      await session.send('HeapProfiler.collectGarbage')
      return Math.round((await session.send('Runtime.getHeapUsage')).usedSize / 1048576)
    }
    const before = await heap()
    // Use the file chooser path. Base64 IPC time is unrelated to Studio.
    const input = 'test-results/grid-' + n + '.json'
    await writeFile(input, data)
    const start = Date.now()
    await page.getByLabel('Open a document').setInputFiles(input)
    const deliveredMs = Date.now() - start
    await page.waitForFunction(name => document.querySelector('[aria-label="Project name"]')?.value === name, doc.name)
    await button('3D').click()
    const first = page.locator('[data-node="box0"]')
    await first.waitFor()
    await page.locator('canvas.native-surface').waitFor()
    const openMs = Date.now() - start
    const select = Date.now()
    await first.click()
    await page.locator('.native-workspace[data-selection="box0"]').waitFor()
    const selectMs = Date.now() - select
    const deltaMiB = await heap() - before
    const edit = Date.now()
    await first.locator('..').locator('button.icon').click()
    await page.locator('.item.hidden [data-node="box0"]').waitFor()
    const editMs = Date.now() - edit
    await button('Undo').click()
    await page.locator('.item.hidden [data-node="box0"]').waitFor({ state: 'detached' })
    assert.deepEqual(layer(await snapshot()).props.objects, objects)
    console.log({ n, bytes: data.length, deliveredMs, openMs, selectMs, editMs, deltaMiB, errors })
    if (n === Math.max(...(sizes.length ? sizes : [8192]))) {
      const nextPage = page.locator('.native-tree nav button').last()
      if (n > 2048 || await nextPage.count()) {
        await first.click()
        await nextPage.click()
        const other = page.locator('[data-node="box128"]')
        await other.locator('..').locator('button.icon').click()
        const hidden = page.locator('.item.hidden [data-node="box128"]')
        await hidden.waitFor({ timeout: 30000 })
        await page.locator('.native-workspace[data-selection="box0"]').waitFor()
        await button('Undo').click()
        await hidden.waitFor({ state: 'detached' })
        await other.waitFor({ timeout: 30000 })
      }
      await page.locator('[data-node="box128"]').click()
      await page.locator('.native-workspace[data-selection="box128"]').waitFor()
      const json = page.waitForEvent('download')
      await button('Project').click()
      await button('Save as JSON').click()
      const saved = await readFile(await (await json).path())
      const copy = JSON.parse(saved)
      assert.deepEqual(layer(copy).props.objects, objects)
      copy.name = 'Reopened grid'
      await writeFile(input, JSON.stringify(copy))
      await page.getByLabel('Open a document').setInputFiles(input)
      await page.waitForFunction(() => document.querySelector('[aria-label="Project name"]').value === 'Reopened grid')
      assert.deepEqual(layer(await snapshot()).props.objects, objects)
      const html = page.waitForEvent('download')
      await button('Export HTML').click()
      const file = 'test-results/capacity-' + n + '.html'
      await (await html).saveAs(file)
      const offline = await browser.newPage({ offline: true })
      offline.setDefaultTimeout(120000)
      offline.on('pageerror', error => errors.push(error.message))
      await offline.addInitScript(() => {
        window.draws = 0
        const gl = WebGL2RenderingContext.prototype
        window.largestBatch = 0
        const instanced = gl.drawElementsInstanced
        gl.drawElementsInstanced = function (...args) {
          window.draws++
          window.largestBatch = Math.max(window.largestBatch, args[4])
          return instanced.apply(this, args)
        }
        const draw = gl.drawElements
        gl.drawElements = function (...args) {
          window.draws++
          return draw.apply(this, args)
        }
      })
      await offline.goto(pathToFileURL(file).href)
      await offline.waitForFunction(() => !!window.stage)
      await offline.evaluate(async () => {
        window.stage.pause()
        window.stage.seek(500)
        await window.stage.whenRendered()
      })
      const frame = offline.frames().find(frame => frame.parentFrame() === offline.mainFrame())
      assert(frame)
      await frame.waitForFunction(n => window.largestBatch === n, n)
      console.log('Verified single instanced grid', await frame.evaluate(() => window.largestBatch))
      const previous = await frame.evaluate(() => window.draws)
      await offline.evaluate(() => window.stage.play())
      await frame.waitForFunction(count => window.draws > count, previous)
      assert.equal(await frame.locator('[role="alert"]:visible').count(), 0)
      await offline.waitForFunction(() => window.stage.state.time > 500)
      await offline.frameLocator('iframe').locator('canvas').first().waitFor()
      await offline.close()
      console.log('JSON round trip and offline HTML playback passed', { jsonBytes: saved.length })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}

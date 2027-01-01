/** node scripts/measure-source-edits.mjs http://localhost:4180/ 5 [catalog-dist]
 * Use a production preview. Each pair starts in a fresh context. Time from
 * Apply click to the draft clearing after preview acknowledgement, not scanout.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'

const [, , url, count = '5', root] = process.argv
assert.ok(url && Number.isInteger(+count) && +count > 0)
const browser = await chromium.launch({ args: process.env.SWIFTSHADER ? ['--enable-unsafe-swiftshader'] : [] })
const trials = []
try {
  for (const [project, file] of [['animation', 'station'], ['engine', 'Motor']]) {
    for (let i = 0; i < +count; i++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' })
      page.setDefaultTimeout(30_000)
      if (root) await page.route('https://**/*', async route => {
        const file = route.request().url().match(/^https:\/\/remakelive\.github\.io\/stage-assets\/(api\/v2\/[\w-]+\.(?:json|bin|jpg))$/)
        if (!file) return route.abort()
        await route.fulfill({ body: await readFile(join(root, file[1])), headers: { 'access-control-allow-origin': '*' } })
      })
      await page.addInitScript(() => {
        window.compilations = 0
        const post = Worker.prototype.postMessage
        Worker.prototype.postMessage = function (message, ...args) {
          if (message?.document?.components && typeof message.id === 'number') window.compilations++
          return post.call(this, message, ...args)
        }
      })
      let wasm = 0
      page.on('request', request => { if (new URL(request.url()).pathname.endsWith('.wasm')) wasm++ })
      await page.goto(new URL('#' + project, url).href)
      await page.waitForFunction(() => window.stageControl)
      const bytes = await page.evaluate(async () => {
        await window.stageControl.execute('pause')
        await window.stageControl.execute('seek', { time: 1500 })
        return new Blob([JSON.stringify(await window.stageControl.execute('get_document', { sources: true }))]).size
      })
      await page.getByRole('tab', { name: 'Código' }).click()
      await page.getByLabel('Archivo', { exact: true }).selectOption(file)
      const input = page.getByLabel('Código fuente')
      const original = await input.inputValue()
      const frame = page.frameLocator('.stage iframe')
      // The current catalog ships Vue source. Opening compiles it once.
      const openingWasm = wasm
      const countCompiles = () => page.evaluate(() => window.compilations)
      const openingCompiles = await countCompiles()
      assert.ok(openingCompiles > 0)
      const elapsed = []
      for (const size of [95, 90]) {
        const next = file === 'station'
          ? original.replace('RADIO FM', 'Radio ' + size).replace('82px', size + 'px')
          : original.replace('width: 100%;', 'width: ' + size + '%;')
        await input.fill(next)
        const apply = page.getByRole('button', { name: 'Aplicar' })
        await apply.evaluate(button => {
          button.addEventListener('click', () => {
            const start = performance.now()
            const observer = new MutationObserver(() => {
              if (document.querySelector('.code .draft')) return
              window.commitMs = performance.now() - start
              observer.disconnect()
            })
            observer.observe(button.parentElement, { childList: true })
          }, { once: true, capture: true })
        })
        await apply.click()
        await page.waitForFunction(() => window.commitMs !== undefined)
        elapsed.push(await page.evaluate(() => { const ms = window.commitMs; delete window.commitMs; return ms }))
        if (file === 'station') {
          const radio = frame.locator('[data-layer=title] header')
          await expect(radio).toContainText('Radio ' + size)
          await expect(radio).toHaveCSS('top', size + 'px')
        } else {
          const motor = frame.locator('[data-layer=motor] canvas')
          await expect.poll(() => motor.evaluate(el => parseFloat(getComputedStyle(el).width))).toBeCloseTo(978 * size / 100, 0)
        }
      }
      assert.equal(wasm, openingWasm)
      assert.equal(await countCompiles(), openingCompiles)
      const renderer = file === 'Motor' ? await frame.locator('[data-layer=motor] canvas').evaluate(canvas => {
        const gl = canvas.getContext('webgl2')
        return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
      }) : undefined
      const structural = (await input.inputValue()).replace('<template>', '<template><span data-probe="structure"></span>')
      await input.fill(structural)
      await page.getByRole('button', { name: 'Aplicar' }).click()
      await expect(frame.locator('[data-probe=structure]').first()).toBeAttached()
      assert.ok(await countCompiles() > openingCompiles)
      assert.equal(wasm, openingWasm)
      trials.push({ project, bytes, renderer, firstMs: elapsed[0], secondMs: elapsed[1], openingWasm, editWasm: wasm - openingWasm })
      console.error(project, i + 1, elapsed)
      await page.close()
    }
  }
  function stats(values) {
    const sorted = values.toSorted((a, b) => a - b)
    const middle = (sorted.length - 1) / 2
    return { median: (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2, p95: sorted[Math.ceil(sorted.length * .95) - 1] }
  }
  const summary = Object.entries(Object.groupBy(trials, row => row.project)).map(([project, rows]) => ({
    project, firstMs: stats(rows.map(row => row.firstMs)), secondMs: stats(rows.map(row => row.secondMs)),
  }))
  console.log(JSON.stringify({ chromium: browser.version(), summary, trials }, null, 2))
} finally { await browser.close() }

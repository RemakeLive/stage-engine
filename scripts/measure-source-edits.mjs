/** node scripts/measure-source-edits.mjs http://localhost:4180/ 5
 * Use a production preview. Each pair starts in a fresh context. Time from
 * Apply click to the draft clearing after preview acknowledgement, not scanout.
 */
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'

const [, , url, count = '5'] = process.argv
assert.ok(url && Number.isInteger(+count) && +count > 0)
const browser = await chromium.launch({ args: process.env.SWIFTSHADER ? ['--enable-unsafe-swiftshader'] : [] })
const trials = []
try {
  for (const [project, file] of [['animation', 'station'], ['engine', 'Motor']]) {
    for (let i = 0; i < +count; i++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' })
      page.setDefaultTimeout(30_000)
      let wasm = 0
      page.on('request', request => { if (new URL(request.url()).pathname.endsWith('.wasm')) wasm++ })
      await page.goto(new URL('#' + project, url).href)
      await page.waitForFunction(() => window.stageControl)
      await page.evaluate(async () => {
        await window.stageControl.execute('pause')
        await window.stageControl.execute('seek', { time: 1500 })
      })
      await page.getByRole('tab', { name: 'Código' }).click()
      await page.getByLabel('Archivo', { exact: true }).selectOption(file)
      const input = page.getByLabel('Código fuente')
      const original = await input.inputValue()
      const frame = page.frameLocator('.stage iframe')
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
      assert.equal(wasm, 0)
      trials.push({ project, firstMs: elapsed[0], secondMs: elapsed[1], wasm })
      console.error(project, i + 1, elapsed)
      await page.close()
    }
  }
  console.log(JSON.stringify({ chromium: browser.version(), trials }, null, 2))
} finally { await browser.close() }

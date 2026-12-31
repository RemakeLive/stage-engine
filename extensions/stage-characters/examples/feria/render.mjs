// Render the real single-file Studio player offline, including its Vue captions.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { createNodeCompiler } from '../../../../dist/compiler-node.js'
import { exportHtml } from '../../../../dist/export.js'
const [source, output, mode] = process.argv.slice(2)
const doc = JSON.parse(await readFile(source, 'utf8'))
const compiler = await createNodeCompiler()
const moduleCode = await readFile(new URL('../../dist/stage-module.mjs', import.meta.url), 'utf8')
const bundle = await compiler.compile(doc, { modules: { 'stage-characters': moduleCode } })
await mkdir(output, { recursive: true })
const file = output + '/index.html'
await writeFile(file, exportHtml(bundle))
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: doc.width, height: doc.height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => window.stage)
  await page.evaluate(() => {
    window.stage.pause()
    window.stage.seek(1)
  })
  await page
    .frameLocator('iframe')
    .first()
    .locator('.characters[aria-busy=false]')
    .waitFor({ timeout: 90000 })
  const frames = Math.ceil((doc.scenes[0].duration * 24) / 1000)
  const samples =
    frames === 240 ? [0, 24, 48, 96, 48] : [32, 111, 210, 306, 420, 502, 591, 675, 750, 907, 990, 1088]
  for (const frame of mode === '--all' ? Array.from({ length: frames }, (_, i) => i) : samples) {
    await page.evaluate(async (n) => {
      window.stage.seek((n * 1000) / 24)
      await window.stage.whenRendered({ timeout: 60000 })
    }, frame)
    if (errors.length) throw Error(errors.join('\n'))
    const alert = await page.frameLocator('iframe').first().locator('[role="alert"]').allTextContents()
    if (alert.some(Boolean)) throw Error(alert.join('\n'))
    const path = output + '/' + String(frame).padStart(4, '0') + '.png'
    await page.screenshot({ path })
    if (mode !== '--all' || !(frame % 24)) console.log(path)
  }
} finally {
  await browser.close()
}

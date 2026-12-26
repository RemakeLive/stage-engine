// Draws the pictures of the blocks and examples that the playground shows. Needs Chromium.
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'

const root = path.dirname(import.meta.dirname)
const out = path.join(root, 'playground/public/thumbnails')
await mkdir(out, { recursive: true })
const server = await createServer({ configFile: path.join(root, 'playground/vite.config.ts'), server: { port: 4189, strictPort: true, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
await page.goto('http://localhost:4189/capture.html')
await page.waitForFunction('globalThis.listThumbnails')
for (const name of await page.evaluate('listThumbnails()')) {
  const failures = await page.evaluate(name => globalThis.renderThumbnail(name), name)
  if (failures.length) throw new Error(`${name}: ${failures.join('\n')}`)
  await page.frameLocator('iframe').locator('[aria-busy=true]').first().waitFor({ state: 'detached' })
  await page.frameLocator('iframe').locator('body').evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 82 })
}
await browser.close()
await server.close()

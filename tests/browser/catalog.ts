import { test as base } from '@playwright/test'
import { readFile } from 'node:fs/promises'
export async function trackCompiler(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args)
        Object.assign(window, { compilerWorker: this })
      }
    }
  })
}

export { expect, type Page, type Locator, type TestInfo } from '@playwright/test'

// Serve only the independently built publisher fixture. Never request live data
// from a test or the application server, which also hosts the control bridge.
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('https://remakelive.github.io/stage-assets/api/v2/**', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').at(-1)!
      if (!/^[a-zA-Z0-9-]+\.(bin|jpg|json)$/.test(file)) return route.abort()
      await route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        contentType: file.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream',
        body: await readFile('.tmp/catalog/dist/api/v2/' + file),
      })
    })
    await use(context)
  },
})

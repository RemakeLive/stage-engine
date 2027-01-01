// Run after both static builds. Keep the editor and its standalone players at the site root.
import { cp, readdir, readFile, stat } from 'node:fs/promises'
import assert from 'node:assert/strict'

const site = 'dist-playground'
const pages = ['index.html', 'capture.html', 'engine.html', 'yoru.html']
for (const file of pages) assert((await stat(site + '/' + file)).isFile(), file)
await cp('docs/.vizepress/dist', site + '/docs', { recursive: true })
if (process.argv.includes('--check')) await check()

async function check() {
  const { preview } = await import('vite')
  const { chromium } = await import('@playwright/test')
  const base = '/stage-engine/'
  const server = await preview({
    configFile: false, appType: 'mpa', base, build: { outDir: site },
    preview: { host: '127.0.0.1', port: 0 },
  })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const docs = origin + base + 'docs/'
  let browser
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
    const page = await browser.newPage({ locale: 'en-US' })
    const errors = []
    const targets = new Map()
    const links = new Set()
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => {
      if (r.url().startsWith(origin) && r.status() >= 400) errors.push(r.url())
    })
    // No reliance on external hosts in CI. Test hosted editor links against this build.
    await page.route('**/*', route => route.request().url().startsWith(origin)
      ? route.continue() : route.abort())
    // The browser suite leaves a development build. Pages omits its local event stream.
    const fixture = '.tmp/catalog/dist/api/v2/'
    const publisher = 'https://remakelive.github.io/stage-assets/api/v2/'
    await page.route(publisher + '**', async route => {
      const file = route.request().url().slice(publisher.length)
      assert(/^[a-zA-Z0-9-]+\.(bin|json|jpg)$/.test(file))
      await route.fulfill({ path: fixture + file, headers: { 'access-control-allow-origin': '*' } })
    })
    await page.route(origin + '/control/events', route => route.abort())
    for (const file of await readdir(site + '/docs')) {
      if (!file.endsWith('.html') || file === '404.html') continue
      const url = docs + (file === 'index.html' ? '' : file)
      const response = await page.goto(url)
      assert.equal(response.status(), 200, url)
      const { ids, hrefs } = await page.evaluate(() => ({
        ids: Array.from(document.querySelectorAll('[id]'), el => el.id),
        hrefs: Array.from(document.links, a => a.href),
      }))
      targets.set(url, new Set(ids))
      for (const href of hrefs) links.add(href)
    }
    // README links target source Markdown. Verify them against the built handbook too.
    const readme = await readFile('README.md', 'utf8')
    for (const [, slug, fragment] of readme.matchAll(/\]\(docs\/([\w-]+)\.md(#[^)]*)?\)/g)) {
      links.add(docs + slug + '.html' + (fragment ?? ''))
    }
    for (const href of links) {
      if (!href.startsWith(origin)) continue
      const [url, hash] = href.split('#')
      assert(targets.has(url), 'Missing page ' + url)
      if (hash) assert(targets.get(url).has(decodeURIComponent(hash)), 'Missing anchor ' + href)
    }
    const editor = 'https://remakelive.github.io/stage-engine/'
    await page.goto(docs)
    await page.getByRole('link', { name: 'Browse examples' }).click()
    await page.waitForURL(docs + 'examples.html')
    const index = JSON.parse(await readFile(fixture + 'projects.json', 'utf8'))
    const examples = index.projects.filter(row => row.editor === 'stage-2d').map(row => row.id)
    for (const id of examples) {
      await page.locator('main a[href="' + editor + '#' + id + '"]').first().waitFor()
    }
    await page.waitForFunction(count => {
      const images = document.querySelectorAll('main img')
      return images.length === count && [...images].every(image => image.naturalWidth > 0)
    }, examples.length)
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox').fill('Yoshino')
    await page.getByRole('option').first().click()
    await page.waitForURL(docs + 'hanami.html*')
    await page.getByRole('heading', { level: 1, name: /Hanami/ }).waitFor()
    for (const file of pages) {
      const response = await page.request.get(origin + base + file)
      assert.equal(response.status(), 200, file)
    }
    await page.goto(origin + base + '#engine')
    await page.waitForFunction(() => document.querySelector('input.name')?.value === 'Engine build')
    await page.frameLocator('iframe').locator('[data-layer=motor] canvas').waitFor()
    assert.deepEqual(errors, [])
    console.log('Checked', targets.size, 'pages,', links.size, 'distinct links, navigation and local search')
  } finally {
    await browser?.close()
    await server.close()
  }
}

// Exercise the built Studio against the producer's published catalog and assets.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const root = process.argv[2]
assert(root, 'Usage: node scripts/check-water-link.mjs <stage-assets/dist> [id...]')
const out = 'test-results/water-link'
mkdirSync(out, { recursive: true })
const publisher = 'https://remakelive.github.io/stage-assets/'
const projects = [
  { id: 'hanami-pond', object: 'planting-0', other: 'planting-2', material: 'material:6', name: '#6 · Jade pond' },
  { id: 'costa', object: 'costa-bay', other: 'costa-villa', material: 'material:0', name: '#0 · Turquoise bay' },
]
const chosen = process.argv.slice(3)
assert(chosen.every(id => projects.some(project => project.id === id)), 'Unknown water project')
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: process.env.STUDIO_BUILD || 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  for (const project of projects) {
    if (chosen.length && !chosen.includes(project.id)) continue
    await check(project, false)
    await check(project, true)
  }
} finally {
  await browser?.close()
  await server.close()
}

async function check(project, mobile) {
  const locale = mobile ? 'es' : 'en'
  const l = (en, es) => mobile ? es : en
  const context = await browser.newContext({
    locale: l('en-US', 'es-ES'), isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  })
  const errors = []
  await context.route('https://**/*', async route => {
    const url = route.request().url()
    const file = url.slice(publisher.length)
    if (!url.startsWith(publisher) || !/^(api\/v[12]|assets)\/[a-zA-Z0-9-]+\.(bin|glb|jpg|webp|json)$/.test(file)) {
      errors.push('Unexpected request ' + url)
      return route.abort()
    }
    await route.fulfill({ body: readFileSync(join(root, file)), headers: { 'access-control-allow-origin': '*' } })
  })
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(60_000)
    const inspector = page.getByRole('region', { name: l('3D inspector', 'Inspector 3D') })
    const shortcut = inspector.getByRole('button', { name: l('Open water settings', 'Abrir ajustes del agua') })
    const node = id => page.locator(`[data-node="${id}"]`)
    const activate = control => mobile ? control.tap() : control.click()
    const panel = name => page.locator('.places').getByRole('button', { name, exact: true })
    const selectObject = async id => {
      if (mobile) await activate(panel('Contenido'))
      await activate(node(id))
      if (mobile) await activate(panel('Editar'))
    }
    await page.goto(base + '#' + project.id)
    await page.locator('canvas.native-surface').waitFor()
    const timeline = page.locator('.timeline .seekable input')
    await timeline.fill('1500')
    await expect(page.locator('.view-label')).toContainText(l('1.50', '1,50'))
    await selectObject(project.other)
    await expect(shortcut).toHaveCount(0)
    await selectObject(project.object)
    await expect(inspector.getByLabel(l('Object name', 'Nombre del objeto'), { exact: true })).toBeEnabled()
    await expect(inspector.getByText(l('Animated outdoors water surface', 'Superficie de agua del exterior animado')))
      .toContainText(project.name.split(' · ')[0])
    await expect(shortcut).toBeInViewport({ ratio: 1 })
    const before = await snapshot(page)
    assert.equal(before.playing, false)
    await page.screenshot({ path: join(out, `${project.id}-${locale}-model.png`) })
    if (mobile) await shortcut.tap()
    else {
      await inspector.getByRole('button', { name: 'Delete object' }).focus()
      await page.keyboard.press('Tab')
      await expect(shortcut).toBeFocused()
      await page.keyboard.press('Enter')
    }
    await expect(inspector.getByRole('heading', { name: l('Lighting', 'Iluminación') })).toBeVisible()
    await expect(node('@world')).toHaveAttribute('aria-pressed', 'true')
    await expect(inspector.getByRole('checkbox', { name: l('Animated outdoors', 'Exterior animado') })).toBeChecked()
    const group = inspector.getByRole('group', { name: l('Water settings', 'Ajustes del agua') })
    await expect(group).toBeFocused()
    await page.screenshot({ path: join(out, `${project.id}-${locale}-settings.png`) })
    const model = group.getByRole('combobox', { name: l('Water model', 'Modelo de agua') })
    const material = group.getByRole('combobox', { name: l('Water material', 'Material de agua') })
    for (const control of [model, material, group.getByLabel(l('Reflections', 'Reflejos'))]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      assert(await control.evaluate(element => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return document.elementFromPoint(x + width / 2, y + height / 2) === element
      }), 'The water control is covered')
    }
    await expect(model).toHaveValue(project.object)
    await expect(material).toHaveValue(project.material)
    await expect(material.locator('option:checked')).toHaveText(project.name)
    if (!mobile) {
      await page.keyboard.press('Tab')
      await expect(model).toBeFocused()
    }
    assert.deepEqual(await snapshot(page), before)
    if (!mobile && project.id === 'costa') {
      await selectObject(project.object)
      await page.getByRole('button', { name: 'Play', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
      await shortcut.press('Enter')
      await expect(group).toBeFocused()
      const playing = await snapshot(page)
      assert.equal(playing.playing, true)
      assert(playing.time >= before.time)
      assert.deepEqual(playing.hash, before.hash)
    }
    assert.deepEqual(errors, [])
    assert.equal(context.pages().length, 1)
    console.log(`${project.id} · ${locale} ${mobile ? 'touch' : 'keyboard'} · binding, focus and unchanged document/playback verified`)
  } finally {
    await context.close()
  }
}

function snapshot(page) {
  return page.evaluate(async () => {
    const document = await window.stageControl.execute('get_document', { sources: true })
    const { state, canUndo, canRedo } = await window.stageControl.execute('get_state')
    const bytes = new TextEncoder().encode(JSON.stringify(document))
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    return { hash, time: state.time, active: state.active, playing: state.playing, canUndo, canRedo }
  })
}

// Exercise the assembled Studio at its Pages subpath. No live catalog, dev
// commands, test hooks in the viewport, or direct calls to Three controls.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium, expect as check } from '@playwright/test'
import { preview } from 'vite'

const expect = check.configure({ timeout: 20000 })
const out = 'test-results/native-3d/'
mkdirSync(out, { recursive: true })
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: 'dist-playground' }, preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
const errors = []
const button = (page, name) => page.getByRole('button', { name, exact: true })
const toolbar = (page, action) => page.locator(`.native-toolbar [data-action="${action}"]`)
const mode = (page, name) => page.locator(`.native-toolbar [data-mode="${name}"]`)
const canvas = page => page.locator('canvas.native-surface')
const timeline = page => page.locator('.timeline .seekable input')
const sceneLayer = doc => doc.scenes[0].layers.find(l => l.component === 'Stage3D')
const snapshot = page => page.evaluate(() => window.stageControl.execute('get_document', { sources: true }))
const overlay = {
  version: 1, name: '2D overlay', width: 1920, height: 1080,
  components: { lowerThird: { source: `<template><h2>Form Workshop</h2></template>
    <style scoped>h2 { margin: 0; padding: 16px 32px; background: #182035;
    color: white; border-left: 12px solid #ff8062; font: 650 54px system-ui }</style>` } },
  scenes: [{ id: 'main', start: 'load', layers: [
    { id: 'lowerThird', component: 'lowerThird', name: 'Title', x: 80, y: 870, width: 520, height: 110 },
  ] }],
}

let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const fixture = await desktop()
  await mobile(fixture)
  await syncLayers(fixture)
  assert.deepEqual(errors, [])
  console.log('Native Studio 3D desktop, mobile and offline export passed')
} finally {
  await browser?.close()
  await server.close()
}

async function studio(mobile = false) {
  const page = await browser.newPage({
    locale: 'en-US', isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  })
  page.on('pageerror', e => errors.push(e.message))
  const runtime = []
  page.on('request', r => { if (r.url().startsWith(base + 'stage-3d/')) runtime.push(r.url().slice(base.length)) })
  await page.route('https://**/*', r => r.abort())
  await page.goto(base)
  await page.waitForFunction(() => !!window.stageControl)
  assert.deepEqual(runtime, [], '2D Studio should start without the optional extension')
  return { page, runtime }
}

async function download(page, action, path) {
  const file = page.waitForEvent('download')
  await button(page, action).click()
  await (await file).saveAs(out + path)
}

async function save(page, path) {
  await button(page, 'Project').click()
  await download(page, 'Save as JSON', path)
  return JSON.parse(readFileSync(out + path))
}

async function open(page, project) {
  await page.getByLabel('Open a document').setInputFiles({
    name: 'scene.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('Project name')).toHaveValue(project.name)
  await button(page, 'Pause').click()
  await timeline(page).fill('1500')
  await expect(timeline(page)).toHaveAttribute('aria-valuetext', '1.500 s')
}

async function ready(page, id = 'box') {
  await expect(page.locator('.native-workspace')).toHaveAttribute('data-selection', id)
  await expect(canvas(page)).toBeVisible()
  // The canvas can mount before async setup completes. Wait for actual paint.
  await expect.poll(() => canvas(page).evaluate(surface => {
    const sample = document.createElement('canvas').getContext('2d')
    sample.drawImage(surface, 0, 0, 1, 1)
    return sample.getImageData(0, 0, 1, 1).data[3]
  })).toBe(255)
  assert.equal(page.context().pages().length, 1)
  assert.equal(await page.locator('.stage iframe').getAttribute('sandbox'), 'allow-scripts')
}

async function desktop() {
  const { page, runtime } = await studio()
  await button(page, 'Project').click()
  await button(page, 'New document').click()
  await open(page, overlay)
  const preview = page.frameLocator('.stage iframe')
  await expect(preview.locator('[data-layer="lowerThird"] h2')).toBeVisible()
  assert.deepEqual(runtime, [])
  await button(page, '3D').click()
  await ready(page)
  assert.deepEqual(runtime.sort(), ['stage-3d/studio-player.json', 'stage-3d/studio-viewport.js'])
  const surface = canvas(page)
  for (const [key, tool] of [['e', 'rotate'], ['r', 'scale'], ['w', 'translate']]) {
    await surface.press(key)
    await expect(mode(page, tool)).toHaveAttribute('aria-pressed', 'true')
  }
  await surface.press('q')
  await expect(toolbar(page, 'space')).toHaveAttribute('aria-pressed', 'true')
  await surface.press('q')
  await expect(toolbar(page, 'space')).toHaveAttribute('aria-pressed', 'false')
  await surface.press('s')
  await expect(button(page, 'Snap')).toHaveAttribute('aria-pressed', 'true')
  await surface.press('s')
  const flight = button(page, 'Free flight')
  const preFlight = await snapshot(page)
  await flight.click()
  await expect(surface).toBeFocused()
  await expect(flight).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.native-guide')).toContainText('WASD')
  const area = await surface.boundingBox()
  await page.mouse.move(area.x + 40, area.y + 60)
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.down()
  await page.mouse.move(area.x + 60, area.y + 55)
  await page.mouse.up()
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'false')
  await page.screenshot({ path: out + 'flight.png' })
  await surface.press('Escape')
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  await surface.press('c')
  await flight.focus()
  await flight.press('Enter')
  await page.keyboard.down('Space')
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.up('Space')
  await surface.press('s')
  await expect(button(page, 'Snap')).toHaveAttribute('aria-pressed', 'false')
  await expect(timeline(page)).toHaveValue('1500')
  await flight.click()
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  assert.deepEqual(await snapshot(page), preFlight)
  await flight.click()
  await page.keyboard.down('w')
  await page.keyboard.press('c')
  await page.keyboard.up('w')
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'true')
  await flight.click()
  await page.keyboard.down('w')
  await page.getByLabel('Project name').focus()
  await page.keyboard.up('w')
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  await flight.click()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  const startView = sceneLayer(await snapshot(page)).props.shots
  await surface.press('f')
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'false')
  await toolbar(page, 'camera').click()
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'true')
  const bounds = await surface.boundingBox()
  await page.mouse.move(bounds.x + 40, bounds.y + 80)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 100, bounds.y + 95, { steps: 3 })
  await page.mouse.up()
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.wheel(0, 60)
  await surface.press('c')
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'true')
  assert.deepEqual(sceneLayer(await snapshot(page)).props.shots, startView)
  const name = page.getByLabel('Project name')
  await name.fill('Form ')
  await name.pressSequentially('Workshop')
  await expect(name).toHaveValue('Form Workshop')
  await expect(mode(page, 'translate')).toHaveAttribute('aria-pressed', 'true')
  await name.press('Tab')
  await page.screenshot({ path: out + 'desktop.png' })
  // A camera edit immediately after scrubbing must not key the previous frame.
  await page.locator('[data-node=""]').click()
  await toolbar(page, 'auto-key').click()
  const heightInput = page.getByLabel('Camera position Y', { exact: true })
  await expect(heightInput).toBeEnabled()
  const blocked = await timeline(page).evaluate(async input => {
    input.value = '1600'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    return document.querySelector('[aria-label="Camera position Y"]')?.matches(':disabled')
  })
  assert.equal(blocked, true, 'Camera edits must wait for the player to acknowledge seek')
  await heightInput.fill('5')
  await heightInput.press('Enter')
  await expect.poll(async () => sceneLayer(await snapshot(page)).props.shots.map(shot => shot.at)).toEqual([0, 1600])
  await button(page, 'Undo').click()
  assert.deepEqual(sceneLayer(await snapshot(page)).props.shots, startView)
  await toolbar(page, 'auto-key').click()
  await page.getByLabel('Add 3D object').selectOption('sphere')
  await ready(page, 'sphere')
  await flight.click()
  await button(page, '2D').click()
  const playhead = await timeline(page).inputValue()
  await expect(button(page, 'Edit objects in 3D')).toBeVisible()
  await expect(page.locator('section.panel option[value="lowerThird"]')).toHaveCount(0)
  await button(page, 'Edit objects in 3D').click()
  await ready(page, 'sphere')
  await expect(flight).toHaveAttribute('aria-pressed', 'false')
  await expect(timeline(page)).toHaveValue(playhead)
  await page.evaluate(() => window.stageControl.execute('seek', { scene: 'main', time: 5000 }))
  await expect(timeline(page)).toHaveValue('5000')
  await surface.press('k')
  await expect(page.locator('.native-keys button[aria-pressed=true]')).toHaveCount(1)
  await page.locator('[data-node=box]').click()
  await timeline(page).fill('1500')
  await expect(timeline(page)).toHaveAttribute('max', '5500')
  await button(page, 'Undo').click()
  await button(page, '2D').click()
  const original = await save(page, 'mixed.json')
  assert.deepEqual(original.scenes[0].layers.map(l => l.component), ['Stage3D', 'lowerThird'])
  await expect(preview.locator('[aria-busy=false] canvas')).toBeVisible()
  await page.screenshot({ path: out + 'mixed.png' })
  await page.locator('.timeline .layer-select').filter({ hasText: 'Title' }).click()
  await expect(page.locator('section.panel option[value="lowerThird"]')).toHaveCount(1)
  await expect(page.locator('section.panel option[value="Stage3D"]')).toHaveCount(0)

  // At scene time 1500 ms the layer clock reads 1000 ms. Its parent has
  // turned 90° about Y and doubled Z. Moving world X writes half to local Z.
  const fixture = structuredClone(original)
  fixture.name = 'Parent transform'
  fixture.scenes[0].duration = 4500
  const layer = sceneLayer(fixture)
  layer.start = 500
  layer.end = 3500
  layer.props.shots = [{ at: 0, from: [0, 1, 6], to: [0, 1, 0], fov: 45 }]
  layer.props.objects = [
    { id: 'box', kind: 'box', position: [0, 0, 0], parent: 'group', color: '#e42526' },
    { id: 'group', kind: 'group', position: [0, 1, 0], keys: [
      { at: 0, position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      { at: 2000, position: [0, 1, 0], rotation: [0, 180, 0], scale: [1, 1, 3] },
      { at: 2500.25, position: [0, 1, 0], rotation: [0, 180, 0], scale: [1, 1, 3] },
    ] },
  ]
  await open(page, fixture)
  await button(page, '3D').click()
  await ready(page)
  // Do not write invisible keys after the clip, including on the scene's final frame.
  for (const t of [3500, 4500]) {
    await timeline(page).fill(String(t))
    await expect(button(page, 'Go to start')).toBeVisible()
    await expect(button(page, 'Add key')).toBeDisabled()
    await surface.press('k')
    assert.deepEqual(sceneLayer(await snapshot(page)).props.objects, layer.props.objects)
  }
  await button(page, 'Go to start').click()
  await expect(timeline(page)).toHaveValue('500')
  await page.evaluate(() => window.stageControl.execute('seek', { scene: 'main', time: 3499.75 }))
  await surface.press('k')
  await expect(button(page, 'Box · 3499 ms')).toHaveCount(1)
  await button(page, 'Undo').click()
  await timeline(page).fill('1500')
  await page.locator('[data-node="group"]').click()
  // An imported key keeps its exact fractional layer time with either navigation path.
  const fractional = button(page, 'Group · 3000.25 ms')
  await fractional.click()
  await expect(fractional).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Remove key')).toBeEnabled()
  const position = page.getByLabel('Position X', { exact: true })
  await position.fill('2')
  await position.press('Enter')
  const groupKeys = async () => sceneLayer(await snapshot(page)).props.objects[1].keys
  await expect.poll(async () => (await groupKeys()).at(-1).position[0]).toBe(2)
  assert.deepEqual((await groupKeys()).map(k => k.at), [0, 2000, 2500.25])
  await button(page, 'Undo').click()
  await button(page, 'Previous key').click()
  await expect(timeline(page)).toHaveValue('2500')
  await button(page, 'Next key').click()
  await expect(fractional).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Remove key').click()
  await expect.poll(async () => (await groupKeys()).length).toBe(2)
  await button(page, 'Undo').click()
  assert.deepEqual(await groupKeys(), layer.props.objects[1].keys)
  await timeline(page).fill('1500')
  await expect(page.getByLabel('Rotation (°) Y', { exact: true })).toHaveValue('90')
  const { x, y, width, height } = await surface.boundingBox()
  await surface.click({ position: { x: width / 2 - .05 * height, y: height * .45 } })
  await ready(page)
  await toolbar(page, 'auto-key').click()
  await expect(toolbar(page, 'auto-key')).toHaveAttribute('aria-pressed', 'true')
  const drag = async (cancel, rotate = false) => {
    await page.evaluate(() => new Promise(requestAnimationFrame))
    const start = Math.round(x + width / 2 + height * (rotate ? .084 : .1))
    const mid = Math.round(y + height * (rotate ? .584 : .5))
    await page.mouse.move(start, mid)
    await page.mouse.down()
    await page.mouse.move(rotate ? start : start + 70, rotate ? mid - 50 : mid, { steps: 6 })
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  await drag(true)
  const before = await snapshot(page)
  assert.deepEqual(sceneLayer(before).props.objects, layer.props.objects)
  for (const tool of ['rotate', 'scale']) {
    await mode(page, tool).click()
    await drag(false, tool === 'rotate')
    const pose = sceneLayer(await snapshot(page)).props.objects[0].keys?.[1]
    assert.equal(pose?.at, 1000)
    if (tool === 'scale') assert(pose.scale[2] > 1, 'Scale must follow the rotated local axis')
    else assert(Math.abs(pose.rotation[0]) > 10, 'World Z rotation should turn local X')
    await button(page, 'Undo').click()
    assert.deepEqual(await snapshot(page), before)
  }
  await mode(page, 'translate').click()
  await drag(false)
  const after = await snapshot(page)
  const keys = sceneLayer(after).props.objects[0].keys
  assert.deepEqual(keys?.map(key => key.at), [0, 1000])
  const [dx, dy, dz] = keys[1].position
  const expected = 70 * 6 * Math.tan(Math.PI / 8) / height
  assert(Math.abs(dx) < .001 && Math.abs(dy) < .001 && Math.abs(dz - expected) < .005,
    'Expected local Z ' + expected + ', received ' + keys[1].position)
  await button(page, 'Box · 500 ms').click()
  await expect(timeline(page)).toHaveValue('500')
  await button(page, 'Box · 1500 ms').click()
  await expect(timeline(page)).toHaveValue('1500')
  await page.screenshot({ path: out + 'keys.png' })

  await button(page, '2D').click()
  await button(page, 'Undo').click()
  assert.deepEqual(await snapshot(page), before, 'One undo must reverse the complete drag')
  await button(page, 'Redo').click()
  assert.deepEqual(await snapshot(page), after)
  await button(page, '3D').click()
  await ready(page)
  await expect(timeline(page)).toHaveValue('1500')
  const saved = await save(page, 'edited.json')
  assert.deepEqual(saved, after)
  await button(page, 'Project').click()
  await button(page, 'New document').click()
  await expect(page.locator('.timeline .layer-select')).toHaveCount(0)
  await open(page, saved)
  assert.deepEqual(await snapshot(page), saved)
  await download(page, 'Export HTML', 'mixed.html')
  await page.locator('.timeline .layer-select').filter({ hasText: 'Stage 3D' }).click()
  await page.keyboard.press('Delete')
  await expect.poll(async () => !!sceneLayer(await snapshot(page))).toBe(false)
  await download(page, 'Export HTML', '2d.html')
  const file = readFileSync(out + '2d.html', 'utf8')
  const { bundle } = JSON.parse(/globalThis\.stageExport=(.*?)<\/script>/s.exec(file)[1])
  assert.deepEqual(Object.keys(bundle.components), ['lowerThird'])
  assert(!Object.hasOwn(bundle.modules, 'stage-characters'))
  // A JSON edit can remove all 3D layers but retain the component map.
  const withoutLayer = structuredClone(saved)
  withoutLayer.name = 'Title only'
  withoutLayer.scenes[0].layers = withoutLayer.scenes[0].layers.filter(l => l.component !== 'Stage3D')
  await open(page, withoutLayer)
  assert(!Object.hasOwn((await snapshot(page)).components, 'Stage3D'))

  // Chapter offsets can change the low bits of the acknowledged scene time.
  const chapters = structuredClone(saved)
  chapters.name = 'Fractional chapters'
  delete chapters.scenes[0].start
  chapters.scenes.push({ id: 'intro', duration: 900, layers: [] })
  chapters.scenes.push({ id: 'outro', duration: 500, layers: [] })
  chapters.sequence = { scenes: ['intro', 'main', 'outro'] }
  const shotLayer = sceneLayer(chapters)
  shotLayer.start = .1
  shotLayer.end = 4500
  shotLayer.props.shots.push({ ...shotLayer.props.shots[0], at: 1000.25 }, { ...shotLayer.props.shots[0], at: 4499.25 })
  await page.getByLabel('Open a document').setInputFiles({
    name: 'chapters.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(chapters)),
  })
  await expect(name).toHaveValue(chapters.name)
  await button(page, 'Pause').click()
  await page.evaluate(layer => window.stageControl.execute('select', { scene: 'main', layer }), shotLayer.id)
  await button(page, '3D').click()
  await ready(page)
  await page.locator('[data-node=""]').click()
  await button(page, 'Camera · 1000.35 ms').click()
  await expect(button(page, 'Remove key')).toBeEnabled()
  await heightInput.fill('4')
  await heightInput.press('Enter')
  const shots = sceneLayer(await snapshot(page)).props.shots
  assert.deepEqual(shots.map(shot => shot.at), [0, 1000.25, 4499.25])
  assert.equal(shots[1].from[1], 4)
  await button(page, 'Next key').click()
  await expect(button(page, 'Camera · 4499.35 ms')).toHaveAttribute('aria-pressed', 'true')
  assert.equal(page.context().pages().length, 1)
  await page.close()
  await offline()
  return { fixture, original }
}

async function offline() {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  page.on('pageerror', e => errors.push(e.message))
  const requests = []
  page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  await page.goto(pathToFileURL(out + 'mixed.html').href)
  await page.waitForFunction(() => !!window.stage)
  await page.evaluate(async () => {
    window.stage.pause()
    window.stage.seek(1500, 'main')
    await window.stage.whenRendered()
  })
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('[data-layer="lowerThird"] h2')).toBeVisible()
  const red = await frame.locator('canvas').evaluate(surface => {
    const gl = surface.getContext('webgl2')
    const pixel = new Uint8Array(4)
    return [-1, 1].map(side => {
      gl.readPixels(surface.width / 2 + side * surface.height * .165, surface.height * .53,
        1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      return pixel[0] > pixel[1] * 2 && pixel[3] === 255
    })
  })
  assert.deepEqual(red, [false, true], 'Export should show the translated red box on the right')
  assert.deepEqual(requests, [])
  // Chromium may omit the vertically mirrored area of an opaque 2D overlay
  // while compositing WebGL. The canvas readback above cannot see this defect.
  const screenshot = await page.screenshot({ path: out + 'offline.png' })
  const [aboveTitle, sky] = await page.evaluate(async png => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + png
    await img.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(img, 0, 0, 128, 72)
    return [20, 100].map(x => Array.from(ctx.getImageData(x, 10, 1, 1).data))
  }, screenshot.toString('base64'))
  assert.deepEqual(aboveTitle, sky, '2D overlay must not leave a mirrored rectangle in the sky')
  await page.close()
}

async function mobile({ fixture, original }) {
  const { page, runtime } = await studio(true)
  // An unsupported layer must be rejected before loading either runtime.
  const invalid = structuredClone(fixture)
  sceneLayer(invalid).props.shaderPack = {}
  await page.getByLabel('Open a document').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)),
  })
  await expect(page.locator('main [role=alert]')).toContainText('Invalid Stage 3D')
  assert.deepEqual(runtime, [])
  await open(page, original)
  await button(page, '3D').tap()
  await ready(page)
  await page.screenshot({ path: out + 'mobile.png' })
  await button(page, '2D').tap()
  await open(page, fixture)
  await button(page, '3D').tap()
  await ready(page)
  await mode(page, 'rotate').tap()
  await expect(mode(page, 'rotate')).toHaveAttribute('aria-pressed', 'true')
  await mode(page, 'translate').tap()
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  const { x, y, width, height } = await canvas(page).boundingBox()
  const cdp = await page.context().newCDPSession(page)
  // Start orbit before a second input enables flight. The first finger's
  // release must reach OrbitControls so the next single touch can orbit.
  const touch = dx => [{ x: x + 26 + dx, y: y + 24 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(0) })
  await toolbar(page, 'flight').evaluate(el => el.click())
  await expect(toolbar(page, 'flight')).toHaveAttribute('aria-pressed', 'true')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await toolbar(page, 'flight').evaluate(el => el.click())
  await toolbar(page, 'camera').tap()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(0) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(40) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(toolbar(page, 'camera')).toHaveAttribute('aria-pressed', 'false')
  await toolbar(page, 'camera').tap()
  const finger = dx => [{ x: x + width / 2 + height * .1 + dx, y: y + height / 2 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger(0) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: finger(30) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(async () => sceneLayer(await snapshot(page)).props.objects[0].position[2]).toBeGreaterThan(0)
  await page.screenshot({ path: out + 'touch.png' })
  await button(page, '2D').tap()
  await expect(timeline(page)).toHaveValue('1500')
  await page.close()
}

// One authored edit may validate its own model once. A second native layer
// must remain untouched, including when the timeline reads its duration.
async function syncLayers({ original }) {
  const { page } = await studio()
  await page.route('**/stage-3d/studio-viewport.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export * from './studio-viewport.js?original'
      import { validateNativeProps as validate } from './studio-viewport.js?original'
      export function validateNativeProps(value, duration) {
        window.checked?.push(value.objects[0].id)
        return validate(value, duration)
      }`,
  }))
  const doc = structuredClone(original)
  doc.name = 'Two native layers'
  const second = structuredClone(sceneLayer(doc))
  second.id = 'other'
  second.props.objects[0].id = 'unrelated'
  second.hidden = true
  doc.scenes[0].layers.push(second)
  await open(page, doc)
  await button(page, '3D').click()
  await ready(page)
  await page.evaluate(() => { window.checked = [] })
  const title = page.getByLabel('Object name', { exact: true })
  const before = await title.inputValue()
  await title.fill('Updated')
  await title.press('Enter')
  await expect(title).toBeEnabled()
  await button(page, 'Undo').click()
  await expect(title).toHaveValue(before)
  await button(page, 'Redo').click()
  await expect(title).toHaveValue('Updated')
  assert.deepEqual(await page.evaluate(() => window.checked), ['box'])
  await button(page, '2D').click()
  await expect(page.locator('.viewport')).toBeVisible()
  // Enqueue a seek and enter synchronously, before the frame replies.
  await button(page, '3D').evaluate(async button => {
    const seeking = window.stageControl.execute('seek', { scene: 'main', time: 1678 })
    button.click()
    await seeking
  })
  await ready(page)
  await expect(timeline(page)).toHaveValue('1678')
  await expect(title).toHaveValue('Updated')
  await button(page, '2D').click()
  await button(page, 'Play').click()
  await expect.poll(async () => Number(await timeline(page).inputValue())).toBeGreaterThan(1678)
  await button(page, '3D').click()
  await ready(page)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(title).toBeEnabled()
  await button(page, '2D').click()
  // A previously closed signal scene still needs its show and initial seek.
  const signal = structuredClone(original)
  signal.scenes[0].start = { signal: 'notify' }
  sceneLayer(signal).start = 300
  await page.evaluate(async document => {
    const execute = window.stageControl.execute
    await execute('set_document', { document })
    await execute('pause')
    await execute('select', { scene: 'main', layer: document.scenes[0].layers[0].id })
  }, signal)
  await button(page, '3D').click()
  await ready(page)
  await expect(timeline(page)).toHaveValue('300')
  await button(page, '2D').click()
  // A queued replacement cannot admit the old project's requested layer.
  await button(page, '3D').evaluate(async (button, document) => {
    const replacing = window.stageControl.execute('set_document', { document })
    button.click()
    await replacing
  }, overlay)
  await expect(canvas(page)).toHaveCount(0)
  assert.equal(sceneLayer(await snapshot(page)), undefined)
  await page.close()
}

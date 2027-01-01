// Exercise the assembled Studio with a self-contained model, independent of
// Three, any external asset server and the public examples catalog.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium, expect as check } from '@playwright/test'
import { preview } from 'vite'

// Duplicate material and clip names force the editor to preserve slot and
// animation indices. Clip 0 slides sideways, clip 1 lifts the same card.
function card(uri, offset = 36) {
  const bin = Buffer.from(new Float32Array([
    -1, 0, 0, 1, 0, 0, 1, 2, 0,
    -1, 0, 0, 1, 2, 0, -1, 2, 0,
    0, 2,
    0, 0, 0, 1, 0, 0,
    0, 0, 0, 0, 1.5, 0,
  ]).buffer)
  const data = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Card' }],
    meshes: [{ primitives: [0, 1].map(material => ({ material, attributes: { POSITION: material } })) }],
    materials: [0, 1].map(() => ({ name: 'Paper', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0 } })),
    buffers: [{ byteLength: bin.length, uri }], bufferViews: [{ buffer: 0, byteLength: bin.length }],
    accessors: [
      ...[0, offset].map(byteOffset => ({
        bufferView: 0, byteOffset, count: 3, componentType: 5126, type: 'VEC3', min: [-1, 0, 0], max: [1, 2, 0],
      })),
      { bufferView: 0, byteOffset: 72, count: 2, componentType: 5126, type: 'SCALAR', min: [0], max: [2] },
      ...[80, 104].map(byteOffset => ({ bufferView: 0, byteOffset, count: 2, componentType: 5126, type: 'VEC3' })),
    ],
    animations: [3, 4].map(output => ({
      name: 'Paper', samplers: [{ input: 2, output }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    })),
  })
  const json = Buffer.from(data.padEnd(Math.ceil(data.length / 4) * 4))
  const header = Buffer.alloc(20), chunk = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + json.length + bin.length, 8)
  header.writeUInt32LE(json.length, 12)
  header.write('JSON', 16)
  chunk.writeUInt32LE(bin.length)
  chunk.write('BIN', 4)
  return Buffer.concat([header, json, chunk, bin])
}

const expect = check.configure({ timeout: 20000 })
const out = 'test-results/native-assets/'
mkdirSync(out, { recursive: true })
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: 'dist-playground' }, preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
const errors = []
const layer = doc => doc.scenes[0].layers.find(l => l.component === 'Stage3D')
let browser, page
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  page = await studioPage(false)
  await studio()
  await page.close()
  await offline()
  await nativeAutosave()
  await largeProjectReload()
  await duplicateConflict()
  page = await studioPage(true)
  await mobile()
  await page.close()
  assert.deepEqual(errors, [])
  console.log('Native GLB clips, materials, actors, keys, outdoors, mobile and offline export passed')
} catch (error) {
  if (page && !page.isClosed()) {
    await page.screenshot({ path: out + 'failure.png' })
    console.error(errors, await page.locator('[role=alert]').allTextContents())
  }
  throw error
} finally {
  await browser?.close()
  await server.close()
}

async function studioPage(mobile) {
  const tab = await browser.newPage({
    locale: mobile ? 'es-ES' : 'en-US', isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  })
  tab.on('pageerror', e => errors.push(e.message))
  tab.on('console', event => {
    if (event.text().includes('Too many active WebGL contexts')) errors.push(event.text())
  })
  await tab.route('https://**/*', r => r.abort())
  await tab.goto(base)
  await tab.waitForFunction(() => !!window.stageControl)
  return tab
}

// Locate the red triangle in normalized viewport pixels. The minimum area
// excludes the red gizmo handle when the model itself is absent.
function cardRow(canvas) {
  return canvas.evaluate(surface => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(surface, 0, 0, 256, 144)
    const pixels = ctx.getImageData(128, 0, 128, 144).data
    let total = 0, count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 100 && pixels[i + 1] < 20 && pixels[i + 2] < 20) {
        total += Math.floor(i / (4 * 128))
        count++
      }
    }
    return count > 60 ? total / count : Infinity
  })
}

async function animateModel({ field, input, button, timeline, props }) {
  const clip = field('GLB clip')
  await expect(clip.locator('option')).toHaveCount(3)
  await expect(clip).toHaveValue('')
  const height = () => cardRow(page.locator('canvas.native-surface'))
  await expect.poll(height).toBeLessThan(144)
  const rest = await height()
  await clip.selectOption('1')
  await input('Rate (×)', 1.5)
  await input('Phase (ms)', 125)
  await timeline.fill('750')
  await expect.poll(height).toBeLessThan(rest - 10)
  // Reversing at 750 ms keeps the local pose at 1250 ms by rebasing phase.
  await button('Reverse').click()
  const reversed = { clip: 1, enabled: true, loop: true, rate: -1.5, phaseMs: 2375 }
  await expect.poll(async () => (await props()).objects[1].animation).toEqual(reversed)
  await page.screenshot({ path: out + 'animation.png' })
  await button('Hold pose').click()
  await expect(field('Rate (×)')).toHaveValue('0')
  await page.locator('[data-node="box"]').click()
  // A normal Studio edit clones the held model even while its panel is gone.
  await page.locator('input.name').fill('Held clip')
  await page.locator('input.name').press('Tab')
  await expect.poll(() => page.evaluate(async () =>
    (await window.stageControl.execute('get_document')).name)).toBe('Held clip')
  await page.evaluate(async () => {
    const control = window.stageControl
    const scene = (await control.execute('get_document')).scenes[0]
    await control.execute('update_layer', { scene: scene.id, layer: scene.layers[0].id, changes: { id: 'held' } })
    await control.execute('update_scene', { scene: scene.id, changes: { id: 'renamed' } })
  })
  await page.locator('[data-node="model"]').click()
  await button('2D').click()
  await button('3D').click()
  await button('Resume').click()
  await expect.poll(async () => (await props()).objects[1].animation).toEqual(reversed)
  await timeline.fill('0')
  await expect(timeline).toHaveValue('0')
  return reversed
}

async function studio() {
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, { exact: true })
  const selection = id => expect(page.locator('.native-workspace')).toHaveAttribute('data-selection', id)
  const snapshot = () => page.evaluate(() => window.stageControl.execute('get_document', { sources: true }))
  const props = async () => layer(await snapshot()).props
  const input = async (name, value) => {
    const control = page.locator('.native-inspector').getByLabel(name, { exact: true })
    await control.fill(String(value))
    await control.press('Enter')
    await expect(control).toBeEnabled()
  }
  const download = async (name, path) => {
    const file = page.waitForEvent('download')
    await button(name).click()
    await (await file).saveAs(out + path)
  }
  const timeline = page.locator('.timeline .seekable input')
  await button('Project').click()
  await button('New document').click()
  await button('3D').click()
  await selection('box')
  await timeline.fill('0')
  // Referenced assets must be rejected before a model enters the project.
  const external = 'https://assets.invalid/card.bin'
  page.on('request', r => { if (r.url() === external) errors.push(r.url()) })
  const original = await snapshot()
  await expect(button('Import GLB')).toBeEnabled()
  await assert.rejects(page.evaluate(() =>
    window.stageControl.execute('edit_stage_3d', {}, 'user')), /No existe el comando/)
  await page.locator('input[accept*=".glb"]').setInputFiles({
    name: 'external.glb', mimeType: 'model/gltf-binary', buffer: card(external),
  })
  await expect(page.locator('main [role=alert]')).toContainText('Could not import model')
  await button('Dismiss notice').click()
  assert.deepEqual(await snapshot(), original)
  const bytes = card()
  const chooser = page.waitForEvent('filechooser')
  await button('Import GLB').click()
  await (await chooser).setFiles({ name: 'Paper.glb', mimeType: 'model/gltf-binary', buffer: bytes })
  await selection('model')
  // Misaligned and truncated POSITION accessors must never enter history.
  const current = await snapshot()
  for (const offset of [99, 104]) {
    await page.locator('input[accept*=".glb"]').setInputFiles({
      name: 'malformed.glb', mimeType: 'model/gltf-binary', buffer: card(undefined, offset),
    })
    await expect(page.locator('main [role=alert]')).toContainText('Could not import model')
    await button('Dismiss notice').click()
    assert.deepEqual(await snapshot(), current)
  }
  const material = field('Model material')
  await expect(material).toHaveValue('material:0')
  await material.selectOption('material:1')
  await field('Base color').fill('#ff0000')
  await expect.poll(async () => (await props()).objects[1].materialOverrides?.slots?.['material:1']?.color).toBe('#ff0000')
  await input('Roughness', .35)
  await expect.poll(async () => (await props()).objects[1].materialOverrides?.slots)
    .toEqual({ 'material:1': { color: '#ff0000', roughness: .35 } })
  await page.screenshot({ path: out + 'materials.png' })
  const animation = await animateModel({ field, input, button, timeline, props })
  await button('Duplicate object').click()
  await selection('model-2')
  await field('GLB clip').selectOption('0')
  await material.selectOption('material:1')
  await input('Roughness', .8)
  const models = (await props()).objects.filter(o => o.kind === 'model')
  assert.deepEqual(models.map(o => o.materialOverrides.slots['material:1'].roughness), [.35, .8])
  assert.deepEqual(models.map(o => o.animation), [animation, { clip: 0, enabled: true, loop: true, rate: 1, phaseMs: 0 }])
  assert(models.every(o => o.glb === bytes.toString('base64')))
  await page.locator('.item').filter({ has: page.locator('[data-node="model-2"]') }).getByLabel(/^Hide /).click()
  await expect.poll(async () => (await props()).objects.at(-1).visible).toBe(false)

  await field('Add 3D object').selectOption('minecraft')
  await selection('actor')
  await expect(field('Rig')).toHaveValue('minecraft')
  await field('Rig').selectOption('R6')
  await input('Height (units)', 2.8)
  await input('Position X', -3)
  await field('Motion').selectOption('walk')
  await timeline.fill('1500')
  await expect(button('Add cue')).toBeEnabled()
  await field('Motion').selectOption('wave')
  await input('Cue speed', 1.5)
  await input('Fade (ms)', 100)
  await page.locator('.native-toolbar [data-action="auto-key"]').click()
  await input('Yaw (°)', 45)
  const beforeMove = await snapshot()
  await input('Position X', -2)
  const afterMove = await snapshot()
  const actor = layer(afterMove).props.actors[0]
  assert.deepEqual(actor.look, { kind: 'roblox', rig: 'R6' })
  assert.equal(actor.height, 2.8)
  assert.deepEqual(actor.cues, [{ at: 0, play: 'walk' }, { at: 1500, play: 'wave', speed: 1.5, fade: 100 }])
  assert.deepEqual(actor.path.map(k => [k.at, k.x, k.yaw ?? 0]), [[0, -3, 0], [1500, -2, 45]])
  await button('Undo').click()
  await expect.poll(snapshot).toEqual(beforeMove)
  await button('Redo').click()
  await expect.poll(snapshot).toEqual(afterMove)
  await button('Remove key').click()
  await expect.poll(async () => (await props()).actors[0].path.length).toBe(1)
  assert.deepEqual((await props()).actors[0].cues, actor.cues)
  await button('Undo').click()
  await button('Duplicate actor').click()
  await selection('actor-2')
  await field('Rig').selectOption('R15')
  await expect.poll(async () => (await props()).actors.map(a => a.look.rig)).toEqual(['R6', 'R15'])
  await button('Delete actor').click()
  await page.locator('[data-node="actor"]').click()
  await button('Previous key').click()
  await expect(timeline).toHaveValue('0')
  await button('Next key').click()
  await expect(timeline).toHaveValue('1500')
  await expect(page.getByText('3D view unavailable')).toHaveCount(0, { timeout: 1000 })
  await expect.poll(() => page.locator('canvas.native-surface').evaluate(surface => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(surface, 0, 0, 1, 1)
    return ctx.getImageData(0, 0, 1, 1).data[3]
  })).toBe(255)
  await page.screenshot({ path: out + 'actor.png' })
  await button('Project').click()
  await download('Save as JSON', 'scene.json')
  const saved = JSON.parse(readFileSync(out + 'scene.json'))
  assert.deepEqual(saved, afterMove)
  await button('Project').click()
  await button('New document').click()
  await expect(page.locator('.timeline .layer-select')).toHaveCount(0)
  await field('Open a document').setInputFiles(out + 'scene.json')
  await expect.poll(snapshot).toEqual(saved)
  await selection('box')
  await page.locator('[data-node="model"]').click()
  await material.selectOption('material:1')
  await expect(field('Base color')).toHaveValue('#ff0000')
  await expect(field('GLB clip')).toHaveValue('1')
  await expect(field('Phase (ms)')).toHaveValue(String(animation.phaseMs))
  await expect(field('Rate (×)')).toHaveValue(String(animation.rate))
  await button('Reset to bind pose').click()
  await expect.poll(async () => (await props()).objects[1].animation).toBeUndefined()
  await button('Undo').click()
  await expect.poll(snapshot).toEqual(saved)
  await download('Export HTML', 'scene.html')

  // Exercise the shared outdoor controls with real GLB material indices.
  // No separate editor or secondary undo stack may be involved.
  await page.locator('[data-node="@world"]').click()
  await field('Animated outdoors').check()
  await input('Rain', .25)
  await field('Water model').selectOption('model')
  await field('Water material').selectOption('material:0')
  await field('Reflections').selectOption('planar')
  await input('Water level (local Y)', .65)
  await field('Sky dome model').selectOption('model')
  await field('Sky dome material').selectOption('material:1')
  await expect.poll(async () => (await props()).atmosphere?.outdoors?.dome?.material).toBe('material:1')
  const weather = await snapshot()
  const outdoors = layer(weather).props.atmosphere.outdoors
  assert.equal(outdoors.rain, .25)
  assert.equal(outdoors.water.level, .65)
  assert.equal(outdoors.water.reflection, 'planar')
  await page.locator('[data-node="model"]').click()
  await button('Delete object').click()
  await expect.poll(async () => (await props()).objects.length).toBe(2)
  const cleaned = (await props()).atmosphere.outdoors
  assert.equal(cleaned.water, undefined)
  assert.equal(cleaned.dome, undefined)
  await button('Undo').click()
  await expect.poll(snapshot).toEqual(weather)
  await button('Project').click()
  await download('Save as JSON', 'weather.json')
  await button('Project').click()
  await button('New document').click()
  await field('Open a document').setInputFiles(out + 'weather.json')
  await selection('box')
  await page.locator('[data-node="@world"]').click()
  await expect(field('Water material')).toHaveValue('material:0')
  await expect(field('Sky dome material')).toHaveValue('material:1')
  await expect.poll(snapshot).toEqual(weather)
  await expect(page.getByText('3D view unavailable')).toHaveCount(0)
}

async function offline() {
  const exported = await browser.newPage({ offline: true, viewport: { width: 960, height: 540 } })
  const requests = []
  exported.on('pageerror', e => errors.push(e.message))
  exported.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  await exported.goto(pathToFileURL(out + 'scene.html').href)
  await exported.waitForFunction(() => !!window.stage)
  await expect(exported.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  async function seek(time) {
    await exported.evaluate(async t => {
      window.stage.pause()
      window.stage.seek(t)
      await window.stage.whenRendered()
    }, time)
    const row = await cardRow(exported.frameLocator('iframe').locator('canvas'))
    assert(Number.isFinite(row), 'Expected the red GLB triangle in the exported frame')
    return row
  }
  const lifted = await seek(750)
  assert(await seek(1500) > lifted + 10, 'Reversed clip must lower the card as the scene advances')
  await exported.screenshot({ path: out + 'offline.png' })
  assert.deepEqual(requests, [])
  await exported.close()
}

async function mobile() {
  const saved = JSON.parse(readFileSync(out + 'scene.json'))
  const actor = layer(saved).props.actors[0]
  actor.look = { ...actor.look, shape: 'slender', colors: { shirt: '#85b2cb' } }
  actor.clips = {
    Saludo: { duration: 1000, loop: true, keys: [{ at: 0, pose: { joints: { armR: [1, 0, .5] } } }] },
  }
  await page.getByLabel('Abrir un documento').setInputFiles({
    name: 'actor.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)),
  })
  await expect(page.locator('canvas.native-surface')).toBeVisible()
  const panel = name => page.locator('.places').getByRole('button', { name })
  await panel('Contenido').tap()
  await page.locator('[data-node="actor"]').tap()
  await panel('Editar').tap()
  await page.getByLabel('Rig', { exact: true }).selectOption('R15')
  const motion = page.getByLabel('Movimiento', { exact: true }).filter({ visible: true })
  await motion.selectOption('Saludo')
  const edited = async () => layer(await page.evaluate(() =>
    window.stageControl.execute('get_document', { sources: true }))).props.actors[0]
  await expect.poll(edited).toEqual({
    ...actor, look: { ...actor.look, rig: 'R15' }, cues: [{ at: 0, play: 'Saludo' }, actor.cues[1]],
  })
  await page.getByText('Apariencia', { exact: true }).tap()
  const shape = page.getByRole('combobox', { name: 'Complexión' })
  await expect(shape).toHaveValue('slender')
  await shape.selectOption('tall')
  await page.getByLabel('Camiseta', { exact: true }).fill('#928aba')
  await expect.poll(async () => (await edited()).look).toEqual({
    kind: 'roblox', rig: 'R15', shape: 'tall', colors: { shirt: '#928aba' },
  })
  assert.deepEqual((await edited()).clips, actor.clips)
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + 'mobile.png' })
  await panel('Lienzo').tap()
  await expect(page.locator('.native-workspace')).toHaveAttribute('data-selection', 'actor')
  await panel('Contenido').tap()
  await page.locator('[data-node="@world"]').tap()
  await panel('Editar').tap()
  await page.getByLabel('Exterior animado').tap()
  await page.getByLabel('Modelo de agua').selectOption('model')
  await page.getByLabel('Material de agua').selectOption('material:0')
  await expect(page.getByLabel('Reflejos', { exact: true })).toHaveValue('sky')
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + 'outdoors-mobile.png' })
}

async function nativeAutosave() {
  const tab = await studioPage(false)
  try {
    await tab.getByRole('button', { name: '3D', exact: true }).click()
    await expect(tab.locator('.native-workspace')).toHaveAttribute('data-selection', 'box')
    await tab.evaluate(async () => {
      const doc = await window.stageControl.execute('get_document', { sources: true })
      doc.credits = { characters: { license: 'Fixture license', url: 'https://example.org/' } }
      doc.styles = '/*' + 'x'.repeat(5.5 * 1024 * 1024) + '*/'
      await window.stageControl.execute('set_document', { document: doc })
    })
    await tab.waitForFunction(() => localStorage.getItem('stage-engine:document')?.startsWith('stage:idb:'))
    await tab.evaluate(async () => {
      const stringify = JSON.stringify
      window.snapshots = 0
      window.mainThreadWrites = 0
      JSON.stringify = function (value, ...args) {
        if (value?.components?.Stage3D && value.styles?.length > 5000000) window.mainThreadWrites++
        return stringify(value, ...args)
      }
      const add = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'snapshots') window.mainThreadWrites++
        return add.apply(this, args)
      }
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (job, ...args) {
        if (job.kind === 'snapshot') {
          window.snapshots++
          // Delay the real worker's completion message, after the IDB commit.
          if (window.holdNext) {
            window.holdNext = false
            const reply = this.onmessage
            this.onmessage = event => {
              window.releaseWrite = () => reply.call(this, event)
            }
          }
        }
        return post.call(this, job, ...args)
      }
      // Sample changes share one project and do not require a player reload.
      await Promise.all(Array.from({ length: 10 }, (_, i) =>
        window.stageControl.execute('send_signal', { name: 'sample' + i, data: { i } })))
    })
    await tab.waitForFunction(() => window.snapshots > 0)
    await expect(tab.getByText('Saved in this browser')).toBeVisible()
    assert.deepEqual(await tab.evaluate(() => [window.snapshots, window.mainThreadWrites]), [1, 0])
    const edit = name => tab.evaluate(name => window.stageControl.execute('update_document', { changes: { name } }), name)
    const pointer = () => tab.evaluate(() => localStorage.getItem('stage-engine:document'))
    const reload = async name => {
      await tab.reload()
      await tab.waitForFunction(() => !!window.stageControl)
      assert.equal(await tab.evaluate(async () => (await window.stageControl.execute('get_document')).name), name)
    }
    const old = await pointer()
    await tab.evaluate(() => { window.holdNext = true })
    await edit('Delayed')
    await tab.waitForFunction(() => !!window.releaseWrite)
    assert.equal(await pointer(), old)
    await edit('Committed')
    await expect.poll(pointer).not.toBe(old)
    const current = await pointer()
    await tab.evaluate(() => { window.releaseWrite(); window.releaseWrite = undefined })
    assert.equal(await pointer(), current)
    // Fail in the worker's actual write path without filling the test machine.
    await tab.route('**/project-worker-*.js', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: `IDBObjectStore.prototype.add = () => {
        throw new DOMException('Storage full', 'QuotaExceededError')
      };
` + await response.text() })
    }, { times: 1 })
    await edit('Over quota')
    await expect(tab.locator('.notice')).toContainText('Could not save')
    assert.equal(await pointer(), current)
    await tab.evaluate(() => { window.holdNext = true })
    await edit('Reload in flight')
    await tab.waitForFunction(() => !!window.releaseWrite)
    assert.equal(await pointer(), current)
    await reload('Reload in flight')
    await edit('Reload pending')
    await reload('Reload pending')
    const previous = await pointer()
    await edit('Reload committed')
    await expect.poll(pointer).not.toBe(previous)
    await reload('Reload committed')
    await edit('With attribution')
    await tab.evaluate(() => window.stageControl.execute('undo'))
    await tab.evaluate(() => window.stageControl.execute('redo'))
    await expect(tab.getByText('Saved in this browser')).toBeVisible()
    await reload('With attribution')
    await tab.getByRole('button', { name: 'Project', exact: true }).click()
    const download = tab.waitForEvent('download')
    await tab.getByRole('button', { name: 'Save as JSON', exact: true }).click()
    const restored = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
    assert.deepEqual(restored.credits, { characters: { license: 'Fixture license', url: 'https://example.org/' } })
    assert.equal(restored.samples.length, 10)
    // A real storage event from a second tab wins the shared pointer.
    const opened = tab.waitForEvent('popup')
    await tab.evaluate(() => { window.open(location.href) })
    const other = await opened
    await other.waitForFunction(() => !!window.stageControl)
    await other.evaluate(() => window.stageControl.execute('new_document', { name: 'Other tab' }))
    await other.waitForFunction(() => localStorage.getItem('stage-engine:document')?.startsWith('{'))
    await edit('Private worker save')
    await tab.waitForFunction(() => sessionStorage.getItem('stage-engine:document')?.startsWith('stage:idb:'))
    await reload('Private worker save')
    assert.equal(JSON.parse(await pointer()).name, 'Other tab')
    await other.close()
  } finally {
    await tab.close()
  }
}

async function largeProjectReload() {
  const tab = await studioPage(false)
  try {
    // Cross the large snapshot threshold without a remote project or a GPU.
    await tab.evaluate(() => window.stageControl.execute('set_document', { document: {
      version: 1, name: 'Previous revision', width: 500, height: 300, components: {},
      styles: '/*' + 'x'.repeat(5.5 * 1024 * 1024) + '*/',
      scenes: [{ id: 'main', start: 'load', layers: [] }],
    } }))
    await tab.waitForFunction(() => localStorage.getItem('stage-engine:document')?.startsWith('stage:idb:'))
    await tab.evaluate(() => window.stageControl.execute('update_document', { changes: { name: 'Latest revision' } }))
    // Reload before the debounce timer fires, with no await between the edit
    // acknowledgement and navigation. A second reload checks pointer recovery.
    for (let i = 0; i < 2; i++) {
      await tab.reload()
      await tab.waitForFunction(() => !!window.stageControl)
      const name = await tab.evaluate(async () => (await window.stageControl.execute('get_document')).name)
      assert.equal(name, 'Latest revision')
      assert.equal(await tab.evaluate(() => sessionStorage.getItem('stage-engine:document')), null)
    }
  } finally {
    await tab.close()
  }
}

async function duplicateConflict() {
  const tab = await studioPage(false)
  const pointer = page => page.evaluate(() => sessionStorage.getItem('stage-engine:document'))
  async function edit(page, name) {
    const old = await pointer(page)
    await page.evaluate(name => window.stageControl.execute('update_document', { changes: { name } }), name)
    await page.waitForFunction(old => sessionStorage.getItem('stage-engine:document') !== old, old)
  }
  async function reload(page, name) {
    await page.reload()
    await page.waitForFunction(() => !!window.stageControl)
    assert.equal(await page.evaluate(async () => (await window.stageControl.execute('get_document')).name), name)
  }
  try {
    // Another save wins before this tab publishes its large document.
    await tab.evaluate(() => {
      localStorage.setItem('stage-engine:document', 'null')
      return window.stageControl.execute('set_document', { document: {
        version: 1, name: 'Private revision', width: 500, height: 300, components: {},
        styles: '/*' + 'x'.repeat(5.5 * 1024 * 1024) + '*/',
        scenes: [{ id: 'main', start: 'load', layers: [] }],
      } })
    })
    await tab.waitForFunction(() => sessionStorage.getItem('stage-engine:document')?.startsWith('stage:idb:'))
    const opened = tab.waitForEvent('popup')
    await tab.evaluate(() => { window.open(location.href) })
    const popup = await opened
    await popup.waitForFunction(() => !!window.stageControl)
    assert.equal(await pointer(popup), await pointer(tab))
    // Age out the startup grace so the active window's lock is essential.
    await tab.evaluate(() => localStorage.setItem('stage-engine:tab-snapshot:' + sessionStorage.getItem('stage-engine:document'), '1'))
    await edit(popup, 'First')
    // A delayed duplicate can still be starting up when the opener edits.
    assert(await tab.evaluate(() => Number(localStorage.getItem(
      'stage-engine:tab-snapshot:' + sessionStorage.getItem('stage-engine:document'))) > Date.now()))
    await tab.evaluate(() => localStorage.setItem('stage-engine:tab-snapshot:' + sessionStorage.getItem('stage-engine:document'), '1'))
    await edit(popup, 'Before reload')
    await reload(tab, 'Private revision')
    // While the tab is away it has no lock. Back must still recover its copy.
    await tab.goto('about:blank')
    for (const name of ['Second', 'Third']) await edit(popup, name)
    await tab.goBack()
    await reload(tab, 'Private revision')
    await edit(tab, 'Parent revision')
    await reload(popup, 'Third')
    await reload(tab, 'Parent revision')
    assert.equal(await tab.evaluate(() => localStorage.getItem('stage-engine:document')), 'null')
    await popup.close()
  } finally {
    await tab.close()
  }
}

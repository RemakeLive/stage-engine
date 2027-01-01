// Run on assembled Pages output. Pass --measure <old build> for a baseline.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium, expect as check } from '@playwright/test'
import { preview } from 'vite'
import { synthesize } from '../src/core/audio.ts'

const expect = check.configure({ timeout: 20000 })
const measure = process.argv[2] === '--measure'
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/',
  build: { outDir: process.env.STUDIO_BUILD ?? process.argv[3] ?? 'dist-playground' }, preview: { host: '127.0.0.1', port: 0 },
})
const source = readFileSync('extensions/stage-characters/src/Characters.vue', 'utf8')
const key = (at, x) => ({ at, position: [x, .6, 0], rotation: [0, 0, 0], scale: [1, 1, 1], interpolation: 'linear' })
const project = {
  version: 1, name: 'Playback', width: 960, height: 540, components: { Characters: { source } },
  scenes: [{ id: 'main', start: 'load', duration: 20000, loop: true,
    audio: [{ id: 'silence', src: synthesize(100, () => 0), loop: true }],
    layers: [{ id: 'box', component: 'Characters', props: {
      actors: [], shots: [{ at: 0, from: [0, 2.2, 12], to: [0, .9, 0], fov: 52 }],
      objects: [{ id: 'box', kind: 'box', color: '#ff0000', position: [0, .6, 0],
        keys: [key(0, -4), key(8000, 4)] }],
    } }],
  }],
}

function instrument() {
  window.draws = window.voices = 0
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const proto = WebGL2RenderingContext.prototype
    const draw = proto[name]
    proto[name] = function (...args) {
      window.draws++
      return draw.apply(this, args)
    }
  }
  for (const name of ['start', 'stop']) {
    const proto = AudioBufferSourceNode.prototype
    const call = proto[name]
    proto[name] = function (...args) {
      window.voices += name === 'start' ? 1 : -1
      return call.apply(this, args)
    }
  }
}

function redColumn(surface) {
  const ctx = document.createElement('canvas').getContext('2d')
  ctx.drawImage(surface, 0, 0, 256, 144)
  const pixels = ctx.getImageData(0, 0, 256, 144).data
  let count = 0, total = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > 100 && pixels[i + 1] < 60 && pixels[i + 2] < 60) {
      total += (i / 4) % 256
      count++
    }
  }
  return count ? Math.round(total / count) : null
}

let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(instrument)
  await page.route('https://**/*', r => r.abort())
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/')
  await page.waitForFunction(() => !!window.stageControl)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  await page.getByLabel('Open a document').setInputFiles({
    name: 'play.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  })
  await expect(page.getByLabel('Project name')).toHaveValue(project.name)
  await click('2D')
  await expect(page.locator('.viewport')).toBeVisible()
  await page.evaluate(() => window.stageControl.execute('pause'))
  await click('Enable audio')
  const timeline = page.locator('.timeline .seekable input')
  const surface = page.locator('canvas.native-surface')
  const frame = page.locator('.stage iframe')
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
  const composition = await (await frame.elementHandle()).contentFrame()
  const counts = async () => ({
    native: await page.evaluate(() => window.draws),
    composition: await composition.evaluate(() => window.draws),
  })
  await timeline.fill('0')
  await expect.poll(async () => (await counts()).composition).toBeGreaterThan(0)
  await click('3D')
  await expect.poll(() => surface.evaluate(redColumn)).not.toBeNull()
  let last = await counts()
  async function sample() {
    const next = await counts()
    const result = {
      time: await timeline.getAttribute('aria-valuetext'),
      native: next.native - last.native, composition: next.composition - last.composition,
      x: await surface.evaluate(redColumn), voices: await page.evaluate(() => window.voices),
    }
    last = next
    return result
  }
  await page.waitForTimeout(1000)
  const idle = await sample()
  for (let t = 100; t <= 1200; t += 100) {
    await timeline.fill(String(t))
    await page.waitForTimeout(140)
  }
  await expect(timeline).toHaveAttribute('aria-valuetext', '1.200 s')
  const seeks = await sample()
  await click('Play')
  const windows = []
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(1000)
    windows.push(await sample())
  }
  await click('Pause')
  await expect.poll(() => page.evaluate(() => window.voices)).toBe(0)
  const time = () => page.evaluate(async () => (await window.stageControl.execute('get_state')).state.time)
  const paused = await time()
  await page.waitForTimeout(150)
  assert.equal(await time(), paused)
  await click('2D')
  await expect(page.locator('.viewport')).toBeVisible()
  assert.equal(await time(), paused)
  const returned = await counts()
  const currentBox = composition.locator('[data-layer="box"] canvas')
  if (!measure) {
    const x = await currentBox.evaluate(redColumn)
    assert.ok(x !== null && x > seeks.x, 'The revealed composition must show the new pose')
  }
  await click('Play')
  await page.waitForTimeout(1000)
  await click('Pause')
  const resumed = (await counts()).composition - returned.composition
  console.log({ idle, seeks, windows, paused, resumed })
  assert.deepEqual(errors, [])
  if (!measure) {
    assert.equal(idle.composition + idle.native, 0)
    assert.equal(seeks.composition, 0)
    assert.ok(seeks.native > 0 && seeks.x !== null)
    let previous = seeks
    for (const sample of windows) {
      assert.equal(sample.composition, 0)
      assert.ok(sample.native > 0 && parseFloat(sample.time) > parseFloat(previous.time))
      assert.ok(sample.x !== null && sample.x > previous.x)
      assert.equal(sample.voices, 1)
      previous = sample
    }
    assert.ok(returned.composition > last.composition && resumed > 0)
    for (const t of [3499.75, 400]) {
      await click('3D')
      await expect(surface).toBeVisible()
      await page.evaluate(time => window.stageControl.execute('seek', { scene: 'main', time }), t)
      await click('2D')
      await expect(page.locator('.viewport')).toBeVisible()
      assert.equal(await time(), t)
    }
    // A playing return transfers scheduling back to the iframe without a pause.
    await click('3D')
    await expect(surface).toBeVisible()
    await click('Play')
    await expect.poll(time).toBeGreaterThan(400)
    await click('2D')
    await expect(page.locator('.viewport')).toBeVisible()
    const live = await time()
    await expect.poll(time).toBeGreaterThan(live)
    await click('Pause')
    assert.deepEqual(errors, [])
  }
} finally {
  await browser?.close()
  await server.close()
}

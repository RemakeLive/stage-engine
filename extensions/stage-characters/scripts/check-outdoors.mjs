// Run from the repository root after scripts/assemble-3d.mjs.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

// Horizontal triangle strip at local y = 0. Only the environment moves.
function lake() {
  const vertices = Buffer.from(new Float32Array([-45, 0, -45, -45, 0, 45, 45, 0, -45, 45, 0, 45]).buffer)
  const text = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ mode: 5, material: 0, attributes: { POSITION: 0 } }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.04, 0.18, 0.25, 1], metallicFactor: 0 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-45, 0, -45], max: [45, 0, 45] },
    ],
    buffers: [{ byteLength: vertices.length }],
    bufferViews: [{ buffer: 0, byteLength: vertices.length }],
  })
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4))
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + json.length + vertices.length, 8)
  header.writeUInt32LE(json.length, 12)
  header.write('JSON', 16)
  bin.writeUInt32LE(vertices.length)
  bin.write('BIN', 4)
  return Buffer.concat([header, json, bin, vertices]).toString('base64')
}
const outdoors = {
  version: 1,
  cycleMs: 20000,
  azimuth: 5,
  elevation: 12,
  travel: 18,
  clouds: 0.48,
  wind: 0.7,
  rain: 0.12,
  water: {
    object: 'lake',
    material: 'material:0',
    level: 0,
    ripples: 0.5,
    reflectivity: 0.9,
    reflection: 'planar',
  },
}
const props = {
  actors: [],
  shots: [{ at: 0, from: [0, 2.2, 9], to: [0, 0.9, 0], fov: 52 }],
  atmosphere: { sky: '#4080cc', horizon: '#fff4dd', floor: false, outdoors },
  objects: [
    { kind: 'model', id: 'lake', glb: lake(), position: [0, 0, 0] },
    { kind: 'box', id: 'tower', color: '#ff1515', position: [-2, 1.25, 0], scale: [2, 2.5, 2] },
  ],
}
const doc = {
  version: 1,
  name: 'Lake',
  width: 960,
  height: 540,
  components: {
    Characters: { source: readFileSync(new URL('../src/Characters.vue', import.meta.url), 'utf8') },
  },
  scenes: [
    {
      id: 'main',
      duration: 20000,
      start: 'load',
      loop: true,
      layers: [{ id: 'objects', component: 'Characters', props }],
    },
  ],
}

// Normalize editor and HTML backing resolutions without capturing controls or overlays.
async function pixels(canvas) {
  return canvas.evaluate(async (el) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const copy = document.createElement('canvas')
    copy.width = 96
    copy.height = 54
    const ctx = copy.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(el, 0, 0, 96, 54)
    return Array.from(ctx.getImageData(0, 0, 96, 54).data)
  })
}
function difference(a, b, start = 0, end = 54) {
  let sum = 0
  for (let i = start * 96 * 4; i < end * 96 * 4; i++) sum += Math.abs(a[i] - b[i])
  return sum / ((end - start) * 96 * 3)
}
const out = 'test-results/outdoors/'
mkdirSync(out, { recursive: true })
const server = await preview({
  configFile: false,
  appType: 'mpa',
  base: '/stage-engine/',
  build: { outDir: 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (/THREE\.WebGLProgram|GL_INVALID|shader error/i.test(m.text())) errors.push(m.text())
  })
  await page.route('https://remakelive.github.io/stage-assets/**', (r) => r.abort())
  const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/stage-3d/'
  const button = (name) => page.getByRole('button', { name, exact: true })
  const label = (name) => page.getByLabel(name, { exact: true })
  const save = async (name, file) => {
    const wait = page.waitForEvent('download')
    await button(name).click()
    await (await wait).saveAs(out + file)
  }
  const ready = () => page.locator('.scene-stage[aria-busy=false]').waitFor()
  const open = async (file) => {
    await page.goto(base)
    await page.locator('input[type=file]').setInputFiles(file)
    await ready()
  }
  const editor = page.locator('.viewport canvas')
  const seek = async (ms) => {
    await label('Time (s)').fill(String(ms / 1000))
    await label('Time (s)').press('Tab')
    return pixels(editor)
  }
  await open({
    name: 'lake.stage.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  })
  const a = await seek(1000),
    b = await seek(6000)
  assert.equal(difference(a, await seek(1000)), 0, 'editor seek must be deterministic')
  const sky = difference(a, b, 0, 14),
    water = difference(a, b, 38)
  console.log('sky and water changes', sky, water)
  assert(sky > 1 && water > 1, 'expected both the sky and the water to animate')
  await button('World').click()
  await label('Reflections').selectOption('sky')
  // At the fixed shot's reflected tower position, only the mirror should show red.
  const point = (39 * 96 + 36) * 4
  const towerTint = (image) => image[point] - image[point + 1]
  const skyOnly = await pixels(editor)
  console.log('planar reflection change', difference(a, skyOnly, 38))
  assert(towerTint(a) > 15 && towerTint(skyOnly) < 10, 'expected the tower in the planar reflection')
  await button('Undo').click()
  await ready()
  assert.equal(difference(a, await pixels(editor)), 0)
  await label('Animated outdoors').uncheck()
  await ready()
  assert.equal(difference(await pixels(editor), await seek(6000)), 0, 'disabled outdoors should be static')
  await button('Undo').click()
  await ready()
  assert.equal(difference(b, await pixels(editor)), 0)
  await save('Export Stage', 'lake.stage.json')
  const saved = JSON.parse(readFileSync(out + 'lake.stage.json'))
  assert.deepEqual(saved.scenes[0].layers[0].props.atmosphere.outdoors, outdoors)
  await open(out + 'lake.stage.json')
  assert.equal(difference(b, await seek(6000)), 0)
  await save('Export HTML', 'lake.html')
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(out + 'lake.html').href)
  await page.waitForFunction(() => !!window.stage)
  const player = page.frameLocator('iframe').first().locator('[aria-busy=false] canvas')
  const offline = async (ms) => {
    await page.evaluate(async (t) => {
      window.stage.pause()
      window.stage.seek(t)
      await window.stage.whenRendered()
    }, ms)
    return pixels(player)
  }
  const first = await offline(1000),
    second = await offline(6000)
  assert.equal(difference(first, await offline(1000)), 0)
  const error = [difference(a, first), difference(b, second)]
  console.log('editor / offline mean RGB error', error)
  assert(error.every((n) => n < 4))
  assert(towerTint(first) > 15, 'expected the reflected tower in the offline player')
  assert(difference(first, second, 0, 14) > 1 && difference(first, second, 38) > 1)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}

// Run from the repository root after scripts/assemble-3d.mjs.
import { chromium } from '@playwright/test'
import { LatheGeometry, Vector2 } from 'three'
import { preview } from 'vite'
import { readFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const out = 'test-results/model-materials/'
mkdirSync(out, { recursive: true })
const adapter = readFileSync(new URL('../src/Characters.vue', import.meta.url), 'utf8')
const blank = {
  version: 1,
  name: 'Glaze study',
  width: 960,
  height: 540,
  components: { Characters: { source: adapter } },
  scenes: [
    {
      id: 'main',
      duration: 4000,
      start: 'load',
      loop: true,
      layers: [
        {
          id: 'objects',
          component: 'Characters',
          props: {
            actors: [],
            objects: [],
            shots: [{ at: 0, from: [0, 2.2, 10], to: [0, 1.4, 4], fov: 34 }],
          },
        },
      ],
    },
  ],
}

// A generated two-material ceramic jar. Both slots share a name to exercise
// index identity. Geometry and the original PNG live in the GLB BIN chunk.
function jar(png) {
  const parts = [],
    bufferViews = [],
    accessors = []
  let length = 0
  function append(buffer) {
    const view = bufferViews.push({ buffer: 0, byteOffset: length, byteLength: buffer.length }) - 1
    const pad = Buffer.alloc((4 - (buffer.length % 4)) % 4)
    parts.push(buffer, pad)
    length += buffer.length + pad.length
    return view
  }
  function lathe(points, material) {
    const g = new LatheGeometry(
      points.map((p) => new Vector2(...p)),
      64,
    )
    function attribute(a, type, box = {}) {
      const bufferView = append(Buffer.from(a.array.buffer))
      return (
        accessors.push({
          bufferView,
          count: a.count,
          componentType: type === 'SCALAR' ? 5123 : 5126,
          type,
          ...box,
        }) - 1
      )
    }
    g.computeBoundingBox()
    const POSITION = attribute(g.attributes.position, 'VEC3', {
      min: g.boundingBox.min.toArray(),
      max: g.boundingBox.max.toArray(),
    })
    const NORMAL = attribute(g.attributes.normal, 'VEC3')
    const TEXCOORD_0 = attribute(g.attributes.uv, 'VEC2')
    return { material, attributes: { POSITION, NORMAL, TEXCOORD_0 }, indices: attribute(g.index, 'SCALAR') }
  }
  const primitives = [
    lathe(
      [
        [0.5, 0],
        [0.52, 0.09],
        [0.69, 0.24],
        [0.83, 0.6],
        [0.88, 1.1],
        [0.88, 1.6],
        [0.82, 1.9],
        [0.72, 2.13],
        [0.49, 2.27],
        [0.46, 2.34],
        [0.51, 2.4],
      ],
      0,
    ),
    lathe(
      [
        [0.52, 2.38],
        [0.55, 2.44],
        [0.41, 2.52],
        [0.1, 2.58],
        [0.17, 2.69],
        [0.14, 2.78],
        [0, 2.8],
      ],
      1,
    ),
  ]
  const image = append(png)
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    buffers: [{ byteLength: length }],
    bufferViews,
    accessors,
    materials: [
      {
        name: 'Porcelain',
        pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.55 },
      },
      {
        name: 'Porcelain',
        pbrMetallicRoughness: { baseColorFactor: [0.95, 0.42, 0.05, 1], metallicFactor: 0.35 },
      },
    ],
    textures: [{ source: 0 }],
    images: [{ bufferView: image, mimeType: 'image/png' }],
  }
  const text = JSON.stringify(doc)
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4, ' '))
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + json.length + length, 8)
  header.writeUInt32LE(json.length, 12)
  header.write('JSON', 16)
  bin.writeUInt32LE(length)
  bin.write('BIN\0', 4)
  return Buffer.concat([header, json, bin, ...parts])
}
async function image(page, blue) {
  const url = await page.evaluate((blue) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = blue ? '#0d50f8' : '#ffffff'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = blue ? '#46ceff' : '#dad6d0'
    for (const y of [6, 12, 100, 106]) ctx.fillRect(0, y, 128, 3)
    if (blue) {
      // Scalloped cobalt glaze, generated only for this browser check.
      for (let y = 32; y < 98; y += 12)
        for (let x = -8; x <= 136; x += 16) {
          const cx = x + (y % 24 === 8 ? 0 : 8)
          for (const r of [4, 7]) {
            ctx.strokeStyle = r === 7 ? '#72d6ff' : '#0b2f9a'
            ctx.lineWidth = 1.6
            ctx.beginPath()
            ctx.arc(cx, y, r, Math.PI, 2 * Math.PI)
            ctx.stroke()
          }
        }
    }
    return canvas.toDataURL()
  }, blue)
  return Buffer.from(url.split(',')[1], 'base64')
}
async function pixels(canvas) {
  return canvas.evaluate((el) => {
    const gl = el.getContext('webgl2')
    return [0.3, 0.7].map((x) => {
      // The exported player and inspector have different backing sizes.
      // Compare the same normalized patch, including variation across the glaze.
      const w = Math.round(el.width * 0.1),
        h = Math.round(el.height * 0.24)
      const rgba = new Uint8Array(w * h * 4)
      gl.readPixels(
        Math.round(x * el.width - w / 2),
        Math.round((el.height - h) / 2),
        w,
        h,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        rgba,
      )
      const mean = [0, 0, 0]
      let square = 0
      for (let i = 0; i < rgba.length; i += 4) {
        for (let c = 0; c < 3; c++) mean[c] += rgba[i + c] / (w * h)
        square += rgba[i + 1] ** 2 / (w * h)
      }
      return [...mean.map(Math.round), Math.round(Math.sqrt(Math.max(0, square - mean[1] ** 2)))]
    })
  })
}
const server = await preview({
  configFile: false,
  appType: 'mpa',
  base: '/stage-engine/',
  build: { outDir: 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/stage-3d/'
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  for (const es of [false, true]) await exercise(es)
} finally {
  await browser?.close()
  await server.close()
}

async function exercise(es) {
  const lang = es ? 'es' : 'en',
    t = (en, esLabel) => (es ? esLabel : en)
  const ctx = await browser.newContext({
    locale: lang,
    viewport: es ? { width: 390, height: 844 } : { width: 1360, height: 820 },
    hasTouch: es,
    isMobile: es,
  })
  await ctx.route('https://remakelive.github.io/stage-assets/**', (r) => r.abort())
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = (name) => page.getByLabel(name, { exact: true })
  const ready = () => page.locator('.scene-stage[aria-busy=false]').waitFor()
  const canvas = page.locator('.viewport canvas')
  const read = async () => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    return pixels(canvas)
  }
  const set = async (name, n) => {
    await input(name).fill(String(n))
    await input(name).press('Tab')
  }
  const save = async (name, path) => {
    const wait = page.waitForEvent('download')
    await button(name).click()
    await (await wait).saveAs(path)
  }
  try {
    await page.goto(base)
    await page
      .locator('input[type=file]')
      .setInputFiles({
        name: 'start.stage.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(blank)),
      })
    await ready()
    const glb = jar(await image(page, false))
    await button(t('Add object', 'Añadir objeto')).click()
    await input(t('Import GLB', 'Importar GLB')).setInputFiles({
      name: 'Glaze.glb',
      mimeType: 'model/gltf-binary',
      buffer: glb,
    })
    const material = input(t('Model material', 'Material del modelo'))
    await material.waitFor()
    assert.equal(await material.locator('option').count(), 2)
    const axis = t('Position X', 'Posición X')
    await set(axis, -1.3)
    await button(t('Duplicate', 'Duplicar')).click()
    await page.locator('.tree-row').nth(3).waitFor()
    await material.waitFor()
    await set(axis, 1.3)
    const before = await read()
    console.log(lang, 'original', before)
    assert(before.every(([r, g, b]) => r > 100 && g > 100 && b > 100))
    const upload = input(t('Replace PNG', 'Cambiar PNG'))
    await material.selectOption('material:1')
    assert.equal(await upload.count(), 0)
    await material.selectOption('material:0')
    await upload.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
    await page.locator('.surface [role=alert]').waitFor()
    assert.deepEqual(await read(), before)
    await upload.setInputFiles({ name: 'azure.png', mimeType: 'image/png', buffer: await image(page, true) })
    await button(t('Reset texture', 'Restaurar textura')).waitFor()
    const blue = await read()
    console.log(lang, 'texture', blue)
    assert.deepEqual(blue[0], before[0])
    assert(blue[1][2] > blue[1][0] * 2)
    await button(t('Reset texture', 'Restaurar textura')).click()
    assert.deepEqual(await read(), before)
    await upload.setInputFiles({ name: 'azure.png', mimeType: 'image/png', buffer: await image(page, true) })
    await button(t('Reset texture', 'Restaurar textura')).waitFor()
    await page.locator('.tree-row').nth(2).click()
    await set(t('Roughness', 'Rugosidad'), 0.24)
    await set(t('Metalness', 'Metal'), 0.1)
    await input(t('Base color', 'Color base')).fill('#e53221')
    const edited = await read()
    console.log(lang, 'edited', edited)
    assert(edited[0][0] > edited[0][2] * 2)
    assert.deepEqual(edited[1], blue[1])
    assert(edited[1][3] > 20, 'expected alternating bands, not a solid color')
    await button(t('Reset material', 'Restaurar material')).click()
    assert.deepEqual(await read(), blue)
    await button(t('Undo', 'Deshacer')).click()
    await ready()
    assert.deepEqual(await read(), edited)
    await page.locator('.tree-row').nth(3).click()
    await page.locator('.surface').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.evaluate(() => scrollTo(0, 0))
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await page.screenshot({ path: out + lang + '.png' })
    const file = out + lang + '.stage.json'
    await save(t('Export Stage', 'Exportar Stage'), file)
    const obj = JSON.parse(readFileSync(file)).scenes[0].layers[0].props.objects
    assert(obj.every((o) => o.glb === glb.toString('base64')))
    assert.equal(obj[0].materialOverrides.slots['material:0'].roughness, 0.24)
    assert.equal(obj[1].materialOverrides.slots['material:0'].baseColorTexture.width, 128)
    await page.goto(base)
    await page.locator('input[type=file]').setInputFiles(file)
    await ready()
    assert.deepEqual(await read(), edited)
    const bad = JSON.parse(readFileSync(file))
    bad.scenes[0].layers[0].props.objects[0].materialOverrides.slots['material:99'] = { color: '#ffffff' }
    await input(t('Open document', 'Abrir documento')).setInputFiles({
      name: 'invalid.stage.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(bad)),
    })
    await page
      .getByText(/compatible/)
      .first()
      .waitFor()
    assert.deepEqual(await read(), edited)
    const html = out + lang + '.html'
    await save(t('Export HTML', 'Exportar HTML'), html)
    await ctx.setOffline(true)
    await page.goto(pathToFileURL(html).href)
    await page.waitForFunction(() => !!window.stage)
    await page.evaluate(async () => {
      window.stage.pause()
      window.stage.seek(1250)
      await window.stage.whenRendered()
    })
    const player = page.frameLocator('iframe').first()
    await player.locator('[aria-busy=false] canvas').waitFor()
    const offline = await pixels(player.locator('canvas'))
    console.log(lang, 'offline', offline)
    assert(offline.every((row, i) => row.every((c, j) => Math.abs(c - edited[i][j]) < 8)))
    assert.deepEqual(errors, [])
  } catch (err) {
    console.error(
      errors,
      await page
        .locator('body')
        .innerText()
        .then((x) => x.slice(-550)),
    )
    await page.screenshot({ path: out + 'error.png' })
    throw err
  } finally {
    await ctx.close()
  }
}

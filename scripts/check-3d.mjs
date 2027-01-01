// Exercise the assembled Pages artifact without relying on a live deployment.
// Optional argument: a Stage Assets build's dist/api/v1 directory.
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { readFileSync, statSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const remote = 'https://remakelive.github.io/stage-assets/api/v1/'
const indexUrl = 'https://remakelive.github.io/stage-assets/api/v2/projects.json'
const folder = process.argv[2]
const out = 'test-results/scene-editor/'
mkdirSync(out, { recursive: true })
const headers = { 'access-control-allow-origin': '*' }
const files = new Map()
function fixtures() {
  // These IDs exist only in the simulated publisher.
  const projects = ['studio-a', 'studio-b'].map((id, i) => {
    const duration = 20000
    const props = {
      actors: [],
      captions: [
        { at: 0, text: 'Opening' },
        { at: 3500, text: 'Second shot' },
      ],
      objects: [
        { id: 'cube', kind: 'box', position: [0, 0, 0] },
        { id: 'bead', kind: 'sphere', position: [1, 0, 0], color: '#ee9922' },
      ],
      shots: [
        { at: 0, from: [3, 1, 5], to: [0, 1, 0] },
        { at: 18000, from: [-2, 1, 6], to: [0, 1, 0] },
      ],
    }
    const json = Buffer.from(
      JSON.stringify({
        version: 1,
        name: id,
        width: 640,
        height: 360,
        duration,
        background: '#aabbcc',
        props,
      }),
    )
    const bytes = gzipSync(json)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const file = id + '-' + sha256 + '.bin',
      thumbnail = id + '.webp'
    files.set(file, bytes)
    files.set(thumbnail, readFileSync('playground/public/stage.svg'))
    const title = { en: 'Example ' + i, es: 'Ejemplo ' + i }
    return {
      id,
      editor: 'stage-3d',
      duration,
      title,
      description: title,
      thumbnail,
      file,
      encoding: 'gzip',
      bytes: bytes.length,
      jsonBytes: json.length,
      sha256,
    }
  })
  files.set('projects.json', Buffer.from(JSON.stringify({ version: 1, projects })))
}
if (!folder) fixtures()
function read(file) {
  assert(/^[a-z0-9-]+\.(bin|json|webp)$/.test(file))
  return folder ? readFileSync(folder + '/' + file) : files.get(file)
}
const { projects } = JSON.parse(read('projects.json'))
const directory = JSON.stringify({ version: 2, projects, blocks: [] })
assert(projects.length >= 2)
const server = await preview({
  configFile: false,
  appType: 'mpa',
  base: '/stage-engine/',
  build: { outDir: 'dist-playground' },
  preview: { host: '127.0.0.1', port: 0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/'
let browser
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  await recovery()
  if (!folder) await switchingLocale()
  for (const [index, item] of projects.entries()) await exercise(item, index % 2 === 1)
} finally {
  await browser?.close()
  await server.close()
}

async function switchingLocale() {
  const item = projects[0]
  for (const { locale, name, projectMenu, sceneName, addObject, viewport } of [
    { locale: 'zh-CN', name: '语言', projectMenu: '项目', sceneName: '场景名称', addObject: '添加 3D 对象', viewport: { width: 1440, height: 900 } },
    { locale: 'hi', name: 'भाषा', projectMenu: 'प्रोजेक्ट', sceneName: 'दृश्य का नाम', addObject: '3D ऑब्जेक्ट जोड़ें', viewport: { width: 390, height: 844 } },
  ]) {
    const ctx = await browser.newContext({ locale: 'en-US', viewport })
    try {
      await ctx.route(indexUrl, r => r.fulfill({ body: directory, headers }))
      await ctx.route(remote + '**', r => r.fulfill({ body: read(r.request().url().slice(remote.length)), headers }))
      const page = await ctx.newPage()
      await page.goto(base + 'stage-3d/?project=' + item.id)
      await page.locator('main[aria-busy=false]').waitFor()
      const authoredName = await page.getByLabel('Scene name').inputValue()
      await page.getByLabel('Language').selectOption(locale)
      assert.equal(await page.locator('html').getAttribute('lang'), locale)
      assert.equal(await page.getByLabel(sceneName).inputValue(), authoredName)
      assert(await page.locator('.scene-header').evaluate(header => header.scrollWidth <= header.clientWidth))

      await page.goto(base)
      await page.getByRole('button', { name: projectMenu, exact: true }).click()
      await page.locator('[data-project="' + item.id + '"]').click()
      await page.locator('.native-surface').waitFor()
      if (viewport.width < 900) await page.locator('.places button').first().click()
      await page.getByLabel(addObject).waitFor()
      await page.getByLabel(name, { exact: true }).selectOption('en')
      await page.getByLabel('Add 3D object').waitFor()
      assert.equal(await page.getByLabel('Project name').inputValue(), item.title.en)
    } finally {
      await ctx.close()
    }
  }
}

async function recovery() {
  const page = await browser.newPage({ locale: 'en-US' })
  const item = projects[0]
  let blocked = true
  await page.route(indexUrl, (r) => (blocked ? r.abort() : r.fulfill({ body: directory, headers })))
  await page.route(remote + '**', async (r) => {
    const file = r.request().url().slice(remote.length)
    if (file.endsWith('.bin')) return r.fulfill({ body: Buffer.alloc(item.bytes), headers })
    await r.fulfill({ body: read(file), headers })
  })
  await page.goto(base + 'stage-3d/?project=' + item.id)
  await page.getByRole('alert').waitFor()
  await page.getByLabel('Language').selectOption('hi')
  await page.getByRole('alert').filter({ hasText: /[\u0900-\u097f]/ }).waitFor()
  await page.getByLabel('भाषा').selectOption('en')
  blocked = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.locator('nav a').first().waitFor()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('.scene-stage').count(), 0)
  let release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  await page.route(remote + '*.bin', async (r) => {
    await pending
    await r.abort().catch(() => {})
  })
  try {
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByRole('progressbar').waitFor()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.locator('nav a').first().waitFor()
    assert.equal(await page.getByRole('alert').count(), 0)
  } finally {
    release()
  }
  await page.close()
}

async function exercise({ id, file: binary, bytes, duration, title }, es) {
  const label = (a, b) => (es ? b : a)
  const ctx = await browser.newContext({
    locale: label('en-US', 'es-ES'),
    viewport: es ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: es,
    hasTouch: es,
  })
  const errors = [],
    downloads = []
  ctx.on('page', (p) => p.on('pageerror', (err) => errors.push(err.message)))
  // Supply an optional silent MP3 through the supplement. All-zero side
  // information and samples, 48 kHz, 128 kb/s, 24 ms per MPEG-1 frame.
  let expectedAudio
  if (!folder && !es) {
    const audio = Buffer.alloc(Math.ceil(duration / 24) * 384)
    for (let i = 0; i < audio.length; i += 384) audio.set([0xff, 0xfb, 0x94, 0], i)
    const sha256 = createHash('sha256').update(audio).digest('hex')
    const file = id + '-' + sha256 + '.mp3'
    const item = { ...projects[0], audio: { file, sha256, bytes: audio.length } }
    expectedAudio = [{ id: 'soundtrack', src: 'data:audio/mpeg;base64,' + audio.toString('base64'), loop: true }]
    await ctx.route(indexUrl, r => r.fulfill({ headers, json: { ...JSON.parse(directory), tours: 'tours.json' } }))
    await ctx.route(indexUrl.replace('projects.json', 'tours.json'), r =>
      r.fulfill({ headers, json: { version: 2, projects: [item] } }))
    await ctx.route(indexUrl.replace('projects.json', file), r => r.fulfill({ headers, body: audio }))
  } else await ctx.route(indexUrl, (r) => r.fulfill({ body: directory, headers }))
  await ctx.route(remote + '**', async (r) => {
    const file = r.request().url().slice(remote.length)
    if (file.endsWith('.bin')) downloads.push(file)
    const body = read(file)
    await r.fulfill({
      body,
      headers,
      contentType: file.endsWith('webp')
        ? folder
          ? 'image/webp'
          : 'image/svg+xml'
        : 'application/octet-stream',
    })
  })
  const home = await ctx.newPage()
  await home.goto(base)
  const titleField = home.locator('input.name:enabled')
  await titleField.waitFor({ state: 'attached' })
  if (!es) {
    await titleField.fill('Preserve this edit')
    await titleField.press('Tab')
    await home.waitForFunction(
      () => JSON.parse(localStorage.getItem('stage-engine:document'))?.name === 'Preserve this edit',
    )
  }
  const original = await titleField.inputValue()
  await home.getByRole('button', { name: label('Project', 'Proyecto'), exact: true }).click()
  const link = home.locator('[data-project="' + id + '"]')
  await link.waitFor()
  assert((await link.innerText()).includes(label(title.en, title.es)))
  await home.screenshot({ path: out + 'menu-' + id + '.png' })
  assert.deepEqual(downloads, [])
  const previousURL = home.url()
  const start = Date.now()
  await link.press('Enter')
  await home.locator('.native-surface').waitFor()
  assert.equal(ctx.pages().length, 1)
  assert.equal(home.url(), base + '#' + id)
  if (expectedAudio) {
    const scene = await home.evaluate(async () =>
      (await window.stageControl.execute('get_document', { sources: true })).scenes[0])
    assert.deepEqual(scene.audio, expectedAudio)
  }
  assert.equal(await titleField.inputValue(), label(title.en, title.es))
  assert.deepEqual(downloads, [binary])
  await home.getByRole('button', { name: label('Undo', 'Deshacer'), exact: true }).click()
  await home.waitForURL(previousURL)
  await titleField.waitFor()
  assert.equal(await titleField.inputValue(), original)
  downloads.length = 0
  // The old URL remains independently usable for legacy projects.
  const page = await ctx.newPage()
  await page.goto(base + 'stage-3d/?project=' + id)
  page.setDefaultTimeout(35000)
  const ready = page.locator('main[aria-busy=false]')
  await ready.waitFor()
  if (!folder) {
    await checkBackground(page.locator('.viewport canvas'))
    assert.equal(await page.locator('.viewport .caption').innerText(), 'Opening')
  }
  assert.deepEqual(downloads, [binary])
  assert.equal(page.url(), base + 'stage-3d/?project=' + id)
  assert.equal(home.url(), previousURL)
  assert.equal(await home.locator('input.name').first().inputValue(), original)
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  console.log(id, bytes, 'bytes', Date.now() - start, 'ms to editor')
  await page.screenshot({ path: out + 'open-' + id + '.png' })
  await page.getByRole('button', { name: label('Play', 'Reproducir'), exact: true }).click()
  const time = page.getByLabel(label('Time (s)', 'Tiempo (s)'), { exact: true })
  await page.waitForFunction((el) => Number(el.value) > 0, await time.elementHandle())
  await page.getByRole('button', { name: label('Pause', 'Pausar'), exact: true }).click()
  const seek = Math.min((duration / 1000) * 0.8, es ? 6 : 16)
  await time.fill(String(seek))
  await time.press('Tab')
  await page.waitForTimeout(400)
  if (!folder) assert.equal(await page.locator('.viewport .caption').innerText(), 'Second shot')
  await page.screenshot({ path: out + 'seek-' + id + '.png' })
  const name = page.getByLabel(label('Scene name', 'Nombre de la escena'))
  await name.fill('Test ' + id)
  await name.press('Tab')
  await page.locator('.tree-row').nth(2).click()
  await page.getByRole('button', { name: label('Visibility', 'Visibilidad') }).click()
  const save = async (button, path) => {
    const d = page.waitForEvent('download')
    await page.getByRole('button', { name: button, exact: true }).click()
    await (await d).saveAs(path)
  }
  const file = out + id + '-edited.stage.json'
  await save(label('Export Stage', 'Exportar Stage'), file)
  const data = JSON.parse(readFileSync(file))
  if (expectedAudio) assert.deepEqual(data.scenes[0].audio, expectedAudio)
  assert.equal(data.name, 'Test ' + id)
  assert(data.components.Characters.source.includes('createShow'))
  assert.equal(data.scenes[0].layers[0].props.objects[0].visible, false)
  await page.goto(base + 'stage-3d/')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.waitForFunction(() => document.querySelector('input.title')?.value.startsWith('Test'))
  await ready.waitFor()
  assert.deepEqual(downloads, [binary])
  const html = out + id + '-export.html'
  await save(label('Export HTML', 'Exportar HTML'), html)
  console.log(
    id,
    data.scenes[0].layers[0].props.objects.length,
    'objects,',
    statSync(html).size,
    'HTML bytes',
  )
  if (!folder && !es) {
    // At 1 s the group has turned 90 degrees and doubled its local Z scale.
    data.scenes[0].layers[0].props.objects = [
      {
        id: 'mount',
        kind: 'group',
        position: [0, 1, 0],
        keys: [
          { at: 0, position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          { at: 2000, position: [0, 1, 0], rotation: [0, 180, 0], scale: [1, 1, 3] },
        ],
      },
      { id: 'child', kind: 'box', position: [0, 0, 0], parent: 'mount' },
    ]
    // Fill the camera track and check that a valid replacement survives reopening.
    data.scenes[0].layers[0].props.shots = Array.from({ length: 10240 }, (_, i) => ({
      at: (i + 1) / 10,
      from: [0, 1, 4],
      to: [0, 1, 0],
    }))
    await page.goto(base + 'stage-3d/')
    await page.locator('input[type=file]').setInputFiles({
      name: 'full.stage.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
    await ready.waitFor()
    const fov = page.getByLabel('Field of view')
    assert(await fov.isDisabled())
    assert(await page.getByRole('button', { name: 'Keyframe', exact: true }).isDisabled())
    await time.fill('1')
    await time.press('Tab')
    await fov.fill('43')
    await fov.press('Tab')
    const full = out + 'full.stage.json'
    await save('Export Stage', full)
    const shots = JSON.parse(readFileSync(full)).scenes[0].layers[0].props.shots
    assert.equal(shots.length, 10240)
    assert.equal(shots[9999].fov, 43)
    await page.goto(base + 'stage-3d/')
    await page.locator('input[type=file]').setInputFiles(full)
    await ready.waitFor()
    await time.fill('1')
    await time.press('Tab')
    await page.locator('.tree-row').filter({ hasText: 'child' }).click()
    const canvas = page.locator('.viewport canvas')
    const { x, y, width, height } = await canvas.boundingBox()
    const viewportHeight = await canvas.evaluate((el) => el.clientHeight)
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + 80, y + height / 2, { steps: 4 })
    await page.mouse.up()
    const moved = out + 'drag.stage.json'
    await save('Export Stage', moved)
    const child = JSON.parse(readFileSync(moved)).scenes[0].layers[0].props.objects[1]
    const key = child.keys.find((k) => k.at === 1000)
    const distance = (80 * 8 * Math.tan((43 * Math.PI) / 360)) / viewportHeight
    assert(
      Math.abs(key.position[0]) < 1e-5 && Math.abs(key.position[2] - distance / 2) < 0.001,
      'Expected a world X drag along local Z, got ' + key.position,
    )
    assert.deepEqual(child.keys[0].position, [0, 0, 0])
  }
  await page.close()
  await ctx.setOffline(true)
  const offline = await ctx.newPage()
  await offline.goto(pathToFileURL(html).href)
  await offline.waitForFunction(() => !!window.stage)
  await offline.evaluate(
    async (t) => {
      window.stage.pause()
      window.stage.seek(t)
      await window.stage.whenRendered()
    },
    Math.min(6000, duration / 2),
  )
  await offline.frameLocator('iframe').first().locator('canvas').waitFor()
  if (!folder)
    await checkBackground(offline.frameLocator('iframe').first().locator('[aria-busy=false] canvas'))
  if (!folder)
    assert.equal(await offline.frameLocator('iframe').first().locator('.caption').innerText(), 'Second shot')
  await offline.screenshot({ path: out + 'offline-' + id + '.png' })
  if (expectedAudio) {
    await offline.evaluate(() => {
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        const result = start.apply(this, args)
        window.firstSound ??= { offset: args[1], duration: this.buffer.duration, loop: this.loop }
        return result
      }
    })
    await offline.getByRole('button', { name: 'Activar audio' }).click()
    await offline.evaluate(() => window.stage.play())
    await offline.waitForFunction(() => !!window.firstSound)
    const clip = await offline.evaluate(() => window.firstSound)
    assert(clip.loop && Math.abs(clip.duration - duration / 1000) <= 0.072)
    assert(clip.offset >= 6 && clip.offset < 8, 'Resume audio at the requested scene time')
  }
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function checkBackground(canvas) {
  const color = await canvas.evaluate((el) => {
    const gl = el.getContext('webgl2')
    const pixel = new Uint8Array(4)
    gl.readPixels(3, el.height - 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    return [...pixel]
  })
  assert.deepEqual(color, [170, 187, 204, 255])
}

import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

const source = `<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
const position = ref(0)
const busy = ref(true)
let timer
onFrame(time => {
  busy.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    position.value = time
    busy.value = false
  }, 60)
})
onBeforeUnmount(() => clearTimeout(timer))
</script>
<template>
  <div :aria-busy="busy" :style="{ width: '40px', height: '40px', background: '#f40', transform: 'translateX(' + position + 'px)' }"></div>
</template>`

test('local PNG capture waits for the frame, streams each sample and leaves the editor unchanged', async ({ page, request, baseURL }, info) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const command = (name: string, args: object = {}) =>
    page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })
  await command('set_document', { document: {
    version: 1, width: 320, height: 180,
    components: { Card: { source } },
    scenes: [
      { id: 'main', duration: 160, layers: [{ id: 'card', component: 'Card' }] },
      { id: 'ambient', start: 'load', duration: 80, layers: [{ id: 'ambient-card', component: 'Card', y: 60 }] },
    ],
    sequence: { scenes: ['main'], loop: true },
  } })
  await command('pause')
  await command('seek', { time: 80 })
  const saved = await command('get_document')

  const target = info.outputPath('sequence')
  await mkdir(info.outputDir, { recursive: true })
  const run = promisify(execFile)
  const cliArgs = ['src/cli.ts', 'frames', target, JSON.stringify({ start: 20, end: 120, fps: 30, width: 160 }), '--url', `${baseURL}/control`]
  const { stdout } = await run(process.execPath, cliArgs)
  expect(JSON.parse(stdout)).toEqual({ directory: target, frames: 3 })
  expect((await readdir(target)).sort()).toEqual(['frame-000000.png', 'frame-000001.png', 'frame-000002.png'])
  const first = await readFile(join(target, 'frame-000000.png'))
  const later = await readFile(join(target, 'frame-000002.png'))
  expect(first.subarray(1, 4).toString()).toBe('PNG')
  expect(first.readUInt32BE(16)).toBe(160)
  expect(first.readUInt32BE(20)).toBe(90)
  expect(first.equals(later)).toBe(false)
  expect(await command('get_document')).toEqual(saved)
  expect((await command('get_state')).state).toMatchObject({ playing: false, time: 80 })

  const replay = await request.post('/control/frames', { data: { start: 20, end: 40, fps: 30, width: 160 } })
  expect(replay.ok()).toBe(true)
  const [sequence, frame, complete] = (await replay.text()).trim().split('\n').map(line => JSON.parse(line))
  expect(sequence).toMatchObject({ type: 'sequence', count: 1 })
  expect(frame).toMatchObject({ type: 'frame', index: 0, time: 20, image: first.toString('base64') })
  expect(complete).toEqual({ type: 'complete', count: 1 })

  const download = page.waitForEvent('download')
  await command('export_html')
  const exported = await readFile((await (await download).path())!, 'utf8')
  const offline = await page.context().newPage()
  try {
    const fixture = 'https://stage-export.test/preview'
    await offline.setViewportSize({ width: 160, height: 90 })
    await offline.route('**/*', route => route.request().url() === fixture
      ? route.fulfill({ contentType: 'text/html', body: exported })
      : route.abort())
    await offline.goto(fixture)
    await offline.waitForFunction(() => 'stage' in window)
    await offline.evaluate(async () => {
      const { stage } = window as any
      stage.pause()
      stage.show('ambient')
      stage.seek(20)
      stage.seek(20, 'ambient')
      await stage.whenRendered()
      // The promise must cover the component timer even after a reverse seek.
      stage.seek(70)
      const obsolete = stage.whenRendered().then(() => '', (error: Error) => error.message)
      stage.seek(20)
      if (!(await obsolete).includes('superseded')) throw new Error('Stale capture was accepted')
      await stage.whenRendered()
    })
    const preview = offline.frameLocator('iframe')
    await expect(preview.locator('[aria-busy=true]')).toHaveCount(0)
    await expect(preview.locator('.stage-root > div')).toHaveCount(2)
    for (const card of await preview.locator('.stage-root > div').all()) {
      await expect(card).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 20, 0)')
    }
    expect((await offline.screenshot({ omitBackground: true, path: info.outputPath('offline.png') })).equals(first)).toBe(true)
  } finally {
    await offline.close()
  }

  await writeFile(join(target, 'keep.txt'), 'existing file')
  await expect(run(process.execPath, cliArgs)).rejects.toThrow('directorio nuevo')
  expect(await readFile(join(target, 'keep.txt'), 'utf8')).toBe('existing file')
})

test('an asynchronous rendering error is associated with its scene, layer and frame', async ({ page, request }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const source = `<script setup>
import { ref } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
const busy = ref(false)
onFrame(async time => {
  if (time < 20) return
  busy.value = true
  await new Promise(resolve => setTimeout(resolve, 60))
  busy.value = false
  throw new Error('frame drawing failed')
})
</script><template><div :aria-busy="busy">Frame</div></template>`
  await page.evaluate(source => (window as any).stageControl.execute('set_document', {
    document: {
      version: 1, width: 160, height: 90, components: { Card: { source } },
      scenes: [{ id: 'main', duration: 100, layers: [{ id: 'card', component: 'Card' }] }],
      sequence: { scenes: ['main'] },
    },
  }), source)
  const result = await request.post('/control/frames', { data: { start: 30, end: 60 } })
  expect(result.ok()).toBe(true)
  const rows = (await result.text()).trim().split('\n').map(line => JSON.parse(line))
  expect(rows).toEqual([
    expect.objectContaining({ type: 'sequence' }),
    { type: 'error', index: 0, error: 'main/card: frame drawing failed' },
  ])
})

test('a synchronous mount failure reaches the capture client before any frames are emitted', async ({ page, request }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(() => (window as any).stageControl.execute('set_document', {
    document: {
      version: 1, width: 160, height: 90,
      components: { Card: { source: "<script setup>throw new Error('frame setup failed')</script><template><div>Frame</div></template>" } },
      scenes: [{ id: 'main', duration: 100, layers: [{ id: 'card', component: 'Card' }] }],
      sequence: { scenes: ['main'] },
    },
  }))
  const result = await request.post('/control/frames', { data: {} })
  expect(result.status()).toBe(400)
  expect(await result.json()).toEqual({ error: 'main/card: frame setup failed' })
})

test('offline render waits identify stuck layers, support cancellation and recover on a later seek', async ({ page }, info) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const source = `<script setup>
    import { onFrame, useLayer } from '@remakelive/stage-engine/component'
    const layer = useLayer()
    onFrame(time => { if (time === 200) throw new Error('bad sample') })
  </script><template>
    <canvas :aria-busy="layer.time > 500" />
    <img v-if="layer.time === 100" src="data:image/png;base64,YQ==" />
  </template>`
  await page.evaluate(source => (window as any).stageControl.execute('set_document', {
    document: { version: 1, width: 320, height: 180, components: {
      Card: { source },
      Broken: { source: "<script setup>throw new Error('bad setup')</script><template><div /></template>" },
    },
      scenes: [{ id: 'opening', duration: 3000, layers: [
        { id: 'logo', component: 'Card' },
        { id: 'broken', component: 'Broken', start: 1200, end: 1600 },
      ] }],
      sequence: { scenes: ['opening'] } },
  }), source)
  const download = page.waitForEvent('download')
  await page.evaluate(() => (window as any).stageControl.execute('export_html'))
  const file = info.outputPath('render.html')
  await (await download).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => 'stage' in window)
  const result = await page.evaluate(async () => {
    const player = (window as any).stage
    player.pause()
    player.seek(1200)
    await player.flush()
    player.seek(1350)
    const broken = await player.whenRendered({ timeout: 400 }).catch((e: Error) => e.message)
    player.seek(700)
    const timeout = await player.whenRendered({ timeout: 400 }).catch((e: Error) => e.message)
    const abort = new AbortController()
    const cancelled = player.whenRendered({ signal: abort.signal }).catch((e: Error) => e.name)
    abort.abort()
    player.seek(200)
    await player.flush()
    const failed = await player.whenRendered().catch((e: Error) => e.message)
    const retry = await player.whenRendered().catch((e: Error) => e.message)
    player.seek(100)
    const image = await player.whenRendered().catch((e: Error) => e.message)
    player.seek(0)
    await player.whenRendered()
    return [broken, timeout, await cancelled, failed, retry, image, player.state.time]
  })
  expect(result).toEqual(['opening/broken: bad setup', expect.stringContaining('opening/logo'), 'AbortError',
    'opening/logo: bad sample', 'opening/logo: bad sample', expect.stringContaining('opening/logo: image'), 0])
})

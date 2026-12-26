import { build } from 'esbuild'
import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { synthesize } from '../../src/core/audio.ts'

const wav = Buffer.from(synthesize(500, t => Math.sin(440 * Math.PI * t)).split(',')[1]!, 'base64')

test('host plays actual decoded buffers and the exported mix works offline', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const voices: AudioBufferSourceNode[] = []
    Object.assign(window, { voices })
    const create = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const source = create.call(this)
      voices.push(source)
      source.onended = () => voices.splice(voices.indexOf(source), 1)
      return source
    }
  })
  const rates = () => page.evaluate(() => (window as any).voices.map((v: AudioBufferSourceNode) => v.playbackRate.value))
  await page.goto('/#music')
  await expect(page.locator('.waveform')).toHaveCount(2, { timeout: 20000 })
  expect(await rates()).toEqual([])
  await page.getByRole('button', { name: 'Activar audio' }).click()
  await expect.poll(rates).not.toEqual([])
  await page.getByLabel('Pausar', { exact: true }).click()
  await expect.poll(rates).toEqual([])
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('seek', { time: 4000 })
    await execute('set_rate', { rate: .5 })
    await execute('set_volume', { volume: .35 })
    await execute('play')
  })
  await expect(page.getByLabel('Volumen general')).toHaveValue('0.35')
  await expect.poll(rates).toEqual([.5, .5])
  await page.getByLabel('Silenciar Percusión').click()
  await expect.poll(rates).toEqual([.5])
  const pending = page.waitForEvent('download')
  await page.getByLabel('Exportar HTML').click()
  const file = info.outputPath('mix.html')
  await (await pending).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.getByText('Activar audio').click()
  await expect.poll(rates).toEqual([1])
  await expect(page.frameLocator('iframe').locator('h1')).toHaveText('Órbita')
  expect(errors).toEqual([])
})

test('imports a file, an HTTPS response and a generated sound', async ({ page }) => {
  await page.route('https://music.example/test.wav', route => route.fulfill({ body: wav, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } }))
  await page.goto('/#music')
  await expect(page.locator('.waveform')).toHaveCount(2, { timeout: 20000 })
  await page.getByLabel('Importar audio').setInputFiles({ name: 'file.wav', mimeType: 'audio/wav', buffer: wav })
  await expect(page.locator('.waveform')).toHaveCount(3)
  await page.getByText('URL', { exact: true }).click()
  await page.getByLabel('URL de audio').fill('https://music.example/test.wav')
  await page.getByText('Incrustar').click()
  await expect(page.locator('.waveform')).toHaveCount(4)
  await page.getByText('Sonidos', { exact: true }).click()
  await page.getByText('Cristal', { exact: true }).click()
  await expect(page.locator('.waveform')).toHaveCount(5)
  await page.getByLabel('Eliminar Cristal').click()
  await expect(page.locator('.waveform')).toHaveCount(4)
})

test('direct mount fetches only authorized origins and stops loops at the scene end', async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ['src/player/stage.ts'], bundle: true, write: false, format: 'iife', globalName: 'engine', define: { 'process.env.NODE_ENV': '"production"' } })
  const requests: string[] = []
  await page.route('https://**/*', route => {
    requests.push(route.request().url())
    return route.fulfill({ body: wav, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.setContent('<button>Play</button><div id="stage"></div>')
  await page.addScriptTag({ content: outputFiles[0]!.text })
  await page.evaluate(() => {
    const scope = window as any
    const audio = ['allowed', 'denied'].map(id => ({ id, src: `https://${id}.example/a.wav`, loop: true }))
    const scene = { id: 'main', layers: [], duration: 5000, audio }
    const bundle = { version: 1, components: {}, modules: {}, document: { version: 1, width: 10, height: 10, scenes: [scene], sequence: { scenes: ['main'] } } }
    const create = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const node = create.call(this)
      node.onended = () => { scope.stopped = true }
      scope.started = true
      return node
    }
    scope.player = scope.engine.mountStage(document.querySelector('#stage'), bundle, { audioOrigins: ['https://allowed.example'] })
    scope.player.on('error', (event: { message: string }) => { scope.failure = event.message })
    document.querySelector('button')!.onclick = () => scope.player.enableAudio()
  })
  await page.getByText('Play').click()
  await page.waitForFunction(() => (window as any).started)
  expect(requests).toEqual(['https://allowed.example/a.wav'])
  expect(await page.evaluate(() => (window as any).failure)).toContain('no autorizado')
  await page.evaluate(() => (window as any).player.seek(4990))
  await page.waitForFunction(() => (window as any).player.state.ended && (window as any).stopped)
})

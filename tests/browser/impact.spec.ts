import { expect, test } from './catalog.ts'
import { pathToFileURL } from 'node:url'

test('Resonancia follows the score in the editor and offline after seeking', async ({ page }, info) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.addInitScript(() => {
    const nodes = new Set<AudioBufferSourceNode>()
    Object.assign(window, { nodes })
    const create = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const node = create.call(this)
      nodes.add(node)
      node.onended = () => nodes.delete(node)
      return node
    }
  })
  const gains = () => page.getByLabel(/^Volumen (Suelo|Pared|Esferas)/).evaluateAll(sliders => sliders.map(s => (s as HTMLInputElement).value))
  const tracks = () => page.evaluate(() => (window as any).nodes.size)
  await page.goto('/#impact')
  await expect(page.locator('.waveform')).toHaveCount(3, { timeout: 20000 })
  expect(await gains()).toEqual(["0.8", "0.8", "0.8"])
  await page.getByLabel('Activar audio', { exact:true }).click()
  await expect.poll(tracks).toBe(3)
  await page.getByLabel('Pausar', { exact:true }).click()
  await expect.poll(tracks).toBe(0)
  const canvas = page.frameLocator('iframe').locator('canvas')
  // Expected cumulative hits from the original simulation at the frame boundaries.
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time:3000 }))
  await expect(canvas).toHaveAttribute('data-impacts', '22')
  const download = page.waitForEvent('download')
  await page.getByLabel('Exportar HTML').click()
  const file = info.outputPath('arena.html')
  await (await download).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.getByText('Activar audio').click()
  await expect.poll(tracks).toBe(3)
  await page.evaluate(() => (window as any).stage.pause())
  await expect.poll(tracks).toBe(0)
  for (const [time,hits] of [[0,0],[387,0],[388,1],[3000,22],[17999,162],[3000,22],[0,0]] as const) {
    await page.evaluate(t => (window as any).stage.seek(t), time)
    await expect(canvas).toHaveAttribute('data-impacts', String(hits))
  }
  expect(errors).toEqual([])
})

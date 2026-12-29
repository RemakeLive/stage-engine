/** node scripts/measure-playback.mjs http://localhost:4180/ 5
 * See docs/performance-playback.md for the measured boundaries and caveats.
 */
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const [, , url, count = '5'] = process.argv
assert.ok(url && Number.isInteger(+count) && +count > 0)
const viewport = { width: 1440, height: 900 }
const targets = [0, 1500, 2700, 4717, 5400]
const runs = []

function stats(samples) {
  const values = samples.toSorted((a, b) => a - b)
  const middle = (values.length - 1) / 2
  const median = (values[Math.floor(middle)] + values[Math.ceil(middle)]) / 2
  return { n: values.length, median, p95: values[Math.ceil(values.length * .95) - 1] }
}

const browser = await chromium.launch({ args: process.env.SWIFTSHADER ? ['--enable-unsafe-swiftshader'] : [] })
try {
  for (let i = 0; i < +count; i++) {
    const page = await browser.newPage({ viewport, locale: 'es-ES', reducedMotion: 'no-preference' })
    let wasm = 0
    page.on('request', r => { if (new URL(r.url()).pathname.endsWith('.wasm')) wasm++ })
    // Motor submits exactly one fullscreen outline pass per rendered frame.
    // Track the actual canvas inside the isolated preview, not editor rAFs.
    await page.addInitScript(() => {
      if (window === top) return
      const frames = window.motorFrames = new WeakMap()
      const prototype = WebGL2RenderingContext.prototype
      const draw = prototype.drawArrays
      prototype.drawArrays = function (...args) {
        draw.apply(this, args)
        if (!frames.has(this.canvas)) frames.set(this.canvas, [])
        frames.get(this.canvas).push(performance.now())
      }
    })
    await page.goto(new URL('#engine', url).href)
    await page.waitForFunction(() => window.stageControl)
    const metadata = await page.evaluate(async () => {
      const { execute } = window.stageControl
      await execute('pause')
      const doc = await execute('get_document', { sources: true })
      return {
        origin: performance.timeOrigin,
        documentBytes: new Blob([JSON.stringify(doc)]).size,
        width: doc.width, height: doc.height,
      }
    })
    const canvas = page.frameLocator('.stage iframe').locator('[data-layer=motor] canvas')
    const { openMs, renderer } = await canvas.evaluate((node, origin) => {
      const gl = node.getContext('webgl2')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        openMs: performance.timeOrigin - origin + window.motorFrames.get(node)[0],
        renderer: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      }
    }, metadata.origin)
    assert.ok(openMs > 0, 'Missing first Motor frame')
    const seekMs = await page.evaluate(async targets => {
      const times = []
      const { execute } = window.stageControl
      await execute('seek', { time: 500 })
      for (const time of targets) {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const start = performance.now()
        const { state, failures } = await execute('seek', { time })
        times.push(performance.now() - start)
        if (state.time !== time || failures.length) throw new Error('Seek failed at ' + time)
      }
      await execute('seek', { time: 0 })
      return times
    }, targets)
    await canvas.evaluate(node => { window.motorFrames.get(node).length = 0 })
    const failures = await page.evaluate(async () => {
      const { execute } = window.stageControl
      await execute('play')
      await new Promise(resolve => setTimeout(resolve, 5400))
      return (await execute('pause')).failures
    })
    assert.deepEqual(failures, [])
    const intervalsMs = await canvas.evaluate(node => {
      const frames = window.motorFrames.get(node)
      return frames.slice(1).map((end, index) => end - frames[index])
    })
    assert.ok(intervalsMs.length, 'Motor did not animate')
    const { documentBytes, width, height } = metadata
    runs.push({ renderer, documentBytes, width, height, wasm, openMs, seekMs, intervalsMs })
    await page.close()
  }
  const statsMs = {
    open: stats(runs.map(run => run.openMs)),
    seek: stats(runs.flatMap(run => run.seekMs)),
    playbackInterval: stats(runs.flatMap(run => run.intervalsMs)),
  }
  console.log(JSON.stringify({ chromium: browser.version(), viewport, targets, statsMs, runs }, null, 2))
} finally {
  await browser.close()
}

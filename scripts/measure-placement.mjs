/** node scripts/measure-placement.mjs http://localhost:4180/ > drag.json
 * Use a production preview. Optional arguments: zoom relative to fit (50/100/150), sample count.
 * Optional fourth argument: engine (default) or yoru.
 * A double rAF brackets a paint opportunity. It cannot tell when a monitor actually scanned it out.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const [, , url, zoom = '100', count = '12', project = 'engine'] = process.argv
assert.ok(url && [50, 100, 150].includes(+zoom) && Number.isInteger(+count) && +count > 0)
assert.ok(project === 'engine' || project === 'yoru')
const target = project === 'engine' ? { scene: 'engine', layer: 'motor' } : { scene: 'main', layer: 'landscape' }
const browser = await chromium.launch({
  headless: process.env.STAGE_HEADED !== '1',
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
  args: process.env.SWIFTSHADER ? ['--enable-unsafe-swiftshader']
    : process.env.STAGE_D3D11 ? ['--enable-gpu', '--use-angle=d3d11'] : [],
})

async function tracePresentation() {
  const session = await browser.newBrowserCDPSession()
  const events = []
  const names = new Set([
    'stage-pointer', 'stage-applied', 'stage-ready', 'stage-release', 'PipelineReporter', 'SendBeginMainFrameToCommit',
    'SubmitCompositorFrameToPresentationCompositorFrame',
  ])
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value) if (names.has(event.name)) events.push(event)
  })
  await session.send('Tracing.start', { categories: 'benchmark,blink.user_timing', transferMode: 'ReportEvents' })
  return async trials => {
    const complete = new Promise(resolve => session.once('Tracing.tracingComplete', resolve))
    await session.send('Tracing.end')
    await complete
    await session.detach()

    // A drag can be acknowledged by Chromium before the iframe receives place.
    // Match the iframe's next rAF to a fully presented main-frame commit.
    const frames = []
    const active = new Map()
    const pointers = []
    const releases = []
    const reporters = []
    const applied = []
    const ready = []
    for (const event of events.sort((a, b) => a.ts - b.ts)) {
      if (event.name === 'stage-pointer') pointers.push(event.ts)
      if (event.name === 'stage-applied') applied.push(event.ts)
      if (event.name === 'stage-ready') ready.push(event)
      if (event.name === 'stage-release') releases.push(event.ts)
      if (!event.id2) continue
      const key = `${event.pid}:${event.tid}:${event.id2.local}`
      if (event.name === 'PipelineReporter' && event.ph === 'b') {
        reporters.push(event)
        if (event.args.frame_reporter?.state === 'STATE_PRESENTED_ALL') active.set(key, { pid: event.pid })
        continue
      }
      const frame = active.get(key)
      if (!frame) continue
      if (event.name === 'SendBeginMainFrameToCommit') {
        if (event.ph === 'b') frame.start = event.ts
        if (event.ph === 'e') frame.end = event.ts
      }
      if (event.name === 'SubmitCompositorFrameToPresentationCompositorFrame' && event.ph === 'e') {
        frames.push({ ...frame, presented: event.ts })
        active.delete(key)
      }
    }
    const times = []
    const phases = []
    let move = 0, call = 0
    assert.equal(releases.length, trials.length, 'Incomplete release trace')
    for (const [i, trial] of trials.entries()) {
      // Count only renderer pipeline reports started during input. A missed
      // host rAF slot is not equivalent to a compositor-dropped frame.
      const pid = ready[call]?.pid
      trial.framesByState = {}
      for (const report of reporters) {
        if (report.pid !== pid || report.ts < pointers[move] || report.ts > releases[i]) continue
        const state = report.args.frame_reporter?.state ?? 'UNKNOWN'
        trial.framesByState[state] = (trial.framesByState[state] ?? 0) + 1
      }
      if (trial.calls === trial.moves) {
        for (let i = 0; i < trial.calls; i++) {
          const mark = ready[call + i]
          const input = pointers[move + i]
          const frame = frames.find(f => f.pid === mark.pid && f.start <= mark.ts && mark.ts <= f.end)
          if (!frame || input > mark.ts) continue
          times.push((frame.presented - input) / 1000)
          const placement = applied[call + i]
          // Raw input can precede the timestamp of the coalesced pointermove.
          // Keep all presentation matches but omit ambiguous phase boundaries.
          if (input <= placement && placement <= mark.ts && mark.ts <= frame.presented) {
            phases.push({
              inputToPlacement: (placement - input) / 1000,
              placementToRaf: (mark.ts - placement) / 1000,
              rafToPresentation: (frame.presented - mark.ts) / 1000,
            })
          }
        }
      }
      move += trial.moves
      call += trial.calls
    }
    assert.equal(pointers.length, move, 'Incomplete pointer trace')
    assert.equal(ready.length, call, 'Incomplete placement trace')
    assert.equal(applied.length, call, 'Incomplete iframe trace')
    return { times, phases }
  }
}
const runs = []
try {
  for (const playing of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' })
    if (process.env.STAGE_LOCAL_CATALOG) {
      await page.route('https://remakelive.github.io/stage-assets/api/v2/**', async route => {
        const file = new URL(route.request().url()).pathname.split('/').at(-1)
        if (!/^[a-zA-Z0-9-]+\.(bin|jpg|json)$/.test(file)) return route.abort()
        await route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          body: await readFile('.tmp/catalog/dist/api/v2/' + file),
        })
      })
    }
    let wasm = 0
    page.on('request', request => { if (new URL(request.url()).pathname.endsWith('.wasm')) wasm++ })
    await page.goto(new URL('#' + project, url).href)
    await page.waitForFunction(() => window.stageControl)
    const frame = await (await page.locator('.stage iframe').elementHandle()).contentFrame()
    const canvas = await frame.locator('[data-layer=' + target.layer + '] canvas').elementHandle()
    // Opening a source example can download the compiler. Count gesture work separately.
    const openWasm = wasm
    wasm = 0
    await page.evaluate(async ({ playing, target }) => {
      const { execute } = window.stageControl
      await execute('pause')
      await execute('seek', { time: 2700 })
      await execute('select', target)
      if (playing) await execute('play')
      window.compilerRequests = 0
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (message, ...rest) {
        if (message?.document && message.id !== undefined) window.compilerRequests++
        return post.call(this, message, ...rest)
      }
      const time = () => performance.timeOrigin + performance.now()
      document.addEventListener('pointermove', e => {
        if (e.buttons) {
          performance.mark('stage-pointer', { startTime: e.timeStamp })
          window.trace.moves.push(performance.timeOrigin + e.timeStamp)
        }
      }, true)
      document.addEventListener('pointerup', e => {
        window.trace.up = time()
        performance.mark('stage-release', { startTime: e.timeStamp })
      }, true)
      window.addEventListener('message', ({ source, data }) => {
        if (source !== document.querySelector('.stage iframe')?.contentWindow) return
        const trace = window.trace
        if (data.kind === 'acknowledged' && trace?.up) {
          trace.replies.push({ id: data.id, revision: data.revision, at: time(), error: data.error })
        }
      })
    }, { playing, target })
    for (let i = 0; i < Math.abs(+zoom - 100) / 25; i++) {
      await page.getByRole('button', { name: +zoom > 100 ? 'Acercar' : 'Alejar', exact: true }).click()
    }
    const title = page.locator('.canvas .box.chosen span')
    const renderer = await canvas.evaluate(node => {
      node.addEventListener('webglcontextlost', () => { window.contextLost = true })
      const gl = node.getContext('webgl2')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    })
    await frame.evaluate(target => {
      window.addEventListener('message', ({ data }) => {
        const trace = window.trace
        if (!trace) return
        if (data.kind === 'load') trace.loads++
        if (data.kind === 'placement' && data.scene === target.scene && data.layer === target.layer) {
          trace.commits++
          trace.commit = { id: data.id, revision: data.revision }
        }
        if (data.kind !== 'call' || data.method !== 'place') return
        performance.mark('stage-applied')
        const index = trace.calls++
        const time = () => performance.timeOrigin + performance.now()
        trace.applied ??= time()
        requestAnimationFrame(() => {
          performance.mark('stage-ready')
          requestAnimationFrame(() => { trace.painted[index] = time() })
        })
      })
    }, target)
    const trials = []
    let stopTrace
    await page.keyboard.down('Alt')
    for (let i = 0; i < +count + 2; i++) {
      const sign = i % 2 ? -1 : 1
      await title.scrollIntoViewIfNeeded()
      const box = await title.boundingBox()
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.evaluate(() => {
        const trace = window.trace = { missed60Hz: 0, moves: [], replies: [] }
        let previous
        function tick(now) {
          if (trace.up) return
          if (trace.moves.length && previous !== undefined) trace.missed60Hz += Math.max(0, Math.round((now - previous) * 60 / 1000) - 1)
          previous = now
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await frame.evaluate(() => { window.trace = { calls: 0, painted: [], loads: 0, commits: 0 } })
      if (i === 2) stopTrace = await tracePresentation()
      await page.mouse.down()
      await page.mouse.move(x + sign * 48, y + sign * 20, { steps: 8 })
      await page.mouse.up()
      await page.waitForFunction(() => window.trace.replies.length, null, { timeout: 8000 })
      await frame.waitForFunction(() => window.trace.calls && window.trace.painted.length === window.trace.calls, null, { timeout: 8000 })
      const { moves, up, missed60Hz } = await page.evaluate(() => window.trace)
      const { applied, painted, calls, loads, commits, commit } = await frame.evaluate(() => window.trace)
      assert.equal(commits, 1, 'Expected one placement commit per drag')
      const reply = await page.waitForFunction(({ id, revision }) =>
        window.trace.replies.find(item => item.id === id && item.revision === revision), commit, { timeout: 8000 })
      const { at: ack, error } = await reply.jsonValue()
      assert.equal(error, undefined, 'Placement failed')
      assert.equal(loads, 0, 'Player reloaded during placement')
      assert.equal(await frame.evaluate(() => window.contextLost), undefined, 'Layer lost its WebGL context')
      assert.equal(await canvas.evaluate(node => node.isConnected), true, 'Layer canvas was replaced')
      if (i < 2) continue
      // A merged batch has no reliable one-to-one correspondence beyond its first paint.
      const samples = moves.length === calls ? painted.map((at, j) => at - moves[j]) : []
      trials.push({
        applyMs: applied - moves[0], paintMs: painted[0] - moves[0], confirmMs: ack - up, moves: moves.length, calls, missed60Hz, samples,
      })
    }
    const compilerRequests = await page.evaluate(() => window.compilerRequests)
    assert.equal(compilerRequests, 0, 'Compiler work during test')
    assert.equal(wasm, 0, 'Compiler download during test')
    function summarize(values) {
      values.sort((a, b) => a - b)
      const middle = (values.length - 1) / 2
      const p50 = (values[Math.floor(middle)] + values[Math.ceil(middle)]) / 2
      return { p50, p95: values[Math.ceil(values.length * .95) - 1] }
    }
    const stats = {}
    for (const key of ['applyMs', 'paintMs', 'confirmMs', 'calls', 'missed60Hz']) {
      stats[key] = summarize(trials.map(item => item[key]))
    }
    const samples = trials.flatMap(item => item.samples)
    if (samples.length) stats.allPaintMs = { ...summarize(samples), samples: samples.length }
    const { times: presentation, phases } = await stopTrace(trials)
    assert.ok(presentation.length, 'No presented frames matched')
    stats.framesByState = {}
    for (const trial of trials) {
      for (const [state, count] of Object.entries(trial.framesByState)) {
        stats.framesByState[state] = (stats.framesByState[state] ?? 0) + count
      }
    }
    stats.presentationMs = {
      ...summarize([...presentation]),
      samples: presentation.length, expected: trials.length * 8,
    }
    if (phases.length) {
      stats.phasesMs = { samples: phases.length }
      for (const key of Object.keys(phases[0])) stats.phasesMs[key] = summarize(phases.map(row => row[key]))
    }
    runs.push({ playing, renderer, openWasm, wasm, compilerRequests, trials, presentation, phases, stats })
    await page.close()
  }
  console.log(JSON.stringify({ browser: browser.version(), project, zoom: +zoom, runs }, null, 2))
} finally {
  await browser.close()
}

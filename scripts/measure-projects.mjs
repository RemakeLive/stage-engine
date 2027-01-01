// node scripts/measure-projects.mjs <production preview URL> <stage-assets/dist> [trials]
// Set RENAME_BURST=1 for ten consecutive Object name edits on Hanami alone.
// Fresh storage and HTTP cache per selection. Serve the same publisher files
// from disk on both revisions. Times include actual Studio and worker startup.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [, , url, root, trials = '10'] = process.argv
assert(url && root && Number.isInteger(+trials) && +trials > 0)
const out = 'test-results/project-measurements'
mkdirSync(out, { recursive: true })
const local = join(out, 'hanami.json')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const hanami = 'hanami-breeze-tour'
const burst = process.env.RENAME_BURST === '1'
try {
  for (let trial = 0; trial < +trials; trial++) {
    for (const id of burst ? [hanami] : ['costa-tour', hanami, 'local']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'en-US' })
      await page.route('https://**/*', route => {
        const file = route.request().url().match(/^https:\/\/remakelive\.github\.io\/stage-assets\/((?:api\/v[12]|assets)\/[\w-]+\.(?:json|bin|glb))$/)
        if (!file) return route.abort()
        return route.fulfill({ body: readFileSync(join(root, file[1])), headers: {
          'access-control-allow-origin': '*', 'timing-allow-origin': '*',
        } })
      })
      await page.addInitScript(instrument)
      await page.goto(url)
      await page.waitForFunction(() => window.stageControl)
      if (id === 'local') await page.locator('input[accept^=".json"]').setInputFiles(local)
      else {
        await page.getByRole('button', { name: 'Project', exact: true }).click()
        await page.getByRole('searchbox').fill(id)
        await page.locator('[data-project="' + id + '"]').click()
      }
      await page.waitForFunction(() => window.times.inspector && window.times.pixels, null, { timeout: 90000 })
      const row = await page.evaluate(() => {
        const t = window.times
        const ends = performance.getEntriesByType('resource').filter(r => /\.(bin|glb)$/.test(r.name)).map(r => r.responseEnd)
        if (ends.length) t.transfer = Math.max(...ends)
        const blocking = t.long.filter(([start]) => start >= t.start && start < t.ready)
          .reduce((total, [, duration]) => total + duration - 50, 0)
        return { ...t, blocking }
      })
      assert(row.start && row.compile && row.ready && row.transfer)
      console.log(JSON.stringify({ trial, id, ...row }))
      if (id === hanami && !trial && !burst) {
        await page.getByRole('button', { name: 'Project', exact: true }).click()
        const file = page.waitForEvent('download')
        await page.getByRole('button', { name: /Save as JSON/i }).click()
        await (await file).saveAs(local)
      }
      if (id === hanami && (burst || trial === +trials - 1)) await measureSaves(page)
      await page.close()
    }
  }
} finally { await browser.close() }

function instrument() {
  if (top !== window) return
  const times = window.times = { long: [], large: 0 }
  const mark = name => times[name] ??= performance.now()
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) times.long.push([entry.startTime, entry.duration])
  }).observe({ type: 'longtask', buffered: true })
  const stringify = JSON.stringify
  JSON.stringify = function (...args) {
    const result = stringify(...args)
    if (result?.length > 10000000) times.large++
    return result
  }
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (job, ...args) {
    if (job?.document?.components?.Stage3D) {
      mark('compile')
      this.addEventListener('message', event => { if (event.data?.bundle) mark('ready') }, { once: true })
    }
    if (job?.kind === 'parse' && job.source instanceof File) {
      this.addEventListener('message', () => mark('transfer'), { once: true })
    }
    return post.call(this, job, ...args)
  }
  addEventListener('click', event => { if (event.target.closest('[data-project]')) mark('start') }, true)
  addEventListener('change', event => { if (event.target.matches('input[type=file]')) mark('start') }, true)
  function sample() {
    const canvas = document.querySelector('.native-surface')
    if (canvas) {
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(canvas, 0, 0, 1, 1)
      if (ctx.getImageData(0, 0, 1, 1).data[3] === 255) return mark('pixels')
    }
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  new MutationObserver(() => {
    const field = document.querySelector('.native-inspector input.title:enabled')
    if (times.start && field && !field.closest('[inert]')) mark('inspector')
  }).observe(document, { attributes: true, childList: true, subtree: true })
}

async function measureSaves(page) {
  await page.evaluate(() => {
    const stats = window.saves = { snapshots: [], references: [], adds: [], writes: [], acks: [] }
    window.times.large = 0
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (job, ...args) {
      const start = performance.now()
      const result = post.call(this, job, ...args)
      if (job.kind === 'snapshot') {
        stats.snapshots.push(performance.now() - start)
        stats.references.push(job.references?.size ?? 0)
      }
      return result
    }
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      const start = performance.now()
      const result = add.apply(this, args)
      if (this.name === 'snapshots') stats.adds.push(performance.now() - start)
      return result
    }
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      const start = performance.now()
      const result = save.call(this, key, value)
      if (key === 'stage-engine:document') stats.writes.push([start, performance.now() - start])
      return result
    }
  })
  const rename = async ({ start, count, prefix }) => {
    for (let index = start; index < start + count; index++) {
      const title = document.querySelector('.native-inspector input.title:enabled')
      title.value = prefix + index
      title.dispatchEvent(new Event('change', { bubbles: true }))
      await window.stageControl.execute('get_state')
      window.saves.acks.push(performance.now())
    }
  }
  if (burst) {
    await page.evaluate(rename, { start: 0, count: 10, prefix: 'Burst ' })
    await page.waitForFunction(() => window.saves.writes.at(-1)?.[0] > window.saves.acks.at(-1))
  } else {
    for (let i = 0; i < 4; i++) {
      await page.evaluate(rename, { start: i, count: 1, prefix: 'Edited ' })
      await page.waitForFunction(index => window.saves.writes.length > index, i)
    }
    await page.evaluate(async () => {
      await Promise.all(Array.from({ length: 10 }, (_, i) =>
        window.stageControl.execute('send_signal', { name: 'sample' + i, data: { i } })))
      window.saves.acks.push(performance.now())
    })
    await page.waitForFunction(() => window.saves.writes.length > 4)
  }
  await page.waitForTimeout(1200)
  const stats = await page.evaluate(async expected => {
    const request = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const db = await request(indexedDB.open('stage-engine:projects'))
    const key = localStorage.getItem('stage-engine:document')
    const json = await request(db.transaction('snapshots').objectStore('snapshots').get(key))
    db.close()
    const project = JSON.parse(json)
    return { ...window.saves, large: window.times.large, length: json.length, samples: project.samples?.length,
      credits: !!project.credits, renamed: project.scenes[0].layers[0].props.objects.some(o => o.name === expected) }
  }, burst ? 'Burst 9' : 'Edited 3')
  console.log(JSON.stringify({ saves: stats }))
  assert(stats.renamed && stats.credits && (burst || stats.samples === 10))
  await page.reload()
  await page.waitForFunction(() => window.stageControl)
  assert(await page.evaluate(async rapid => {
    const doc = await window.stageControl.execute('get_document', { sources: true })
    return doc.scenes[0].layers[0].props.objects.some(o => o.name === (rapid ? 'Burst 9' : 'Edited 3')) &&
      (rapid || doc.samples?.length === 10)
  }, burst))
}

// Optional full-catalog probe. Pass the assembled Stage Assets dist directory.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const root = process.argv[2]
assert(root, 'Usage: node scripts/check-native-sync.mjs ../stage-assets/dist')
const build = process.env.STUDIO_BUILD || 'dist-playground'
const server = await preview({ configFile:false, appType:'mpa', base:'/stage-engine/',
  build:{outDir:build}, preview:{host:'127.0.0.1',port:0} })
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage({locale:'en-US',viewport:{width:1280,height:800}})
  page.setDefaultTimeout(60000)
  const prefix = 'https://remakelive.github.io/stage-assets/'
  await page.route(prefix+'**', route => {
    const file = route.request().url().slice(prefix.length)
    if (!/^(api\/v[12]|assets)\/[a-zA-Z0-9-]+\.(glb|bin|jpg|webp|json)$/.test(file)) return route.abort()
    return route.fulfill({body:readFileSync(join(root,file)),headers:{'access-control-allow-origin':'*'}})
  })
  // Count public native validation calls only, without changing the compiled validator.
  await page.route('**/stage-3d/studio-viewport.js', route => route.fulfill({contentType:'text/javascript',body:
    "export * from './studio-viewport.js?original'; import {validateNativeProps as original} from './studio-viewport.js?original'; export function validateNativeProps(...args){window.validations++;return original(...args)}"}))
  await page.addInitScript(() => {
    window.validations = 0
    window.messages = []
    window.times = new Map()
    const start = () => { window.started = performance.now() }
    addEventListener('keydown',start,true)
    addEventListener('click',start,true)
    addEventListener('message', ({data:d}) => {
      if (d?.probe) window.messages.push({...d,elapsed:window.times.get(d.id)})
      if (d?.kind === 'acknowledged') {
        const row = window.messages.findLast(m => m.id === d.id)
        const elapsed = Math.round(performance.now()-window.started)
        window.times.set(d.id,elapsed)
        if (row) row.elapsed = elapsed
      }
    })
  })
  const button = name => page.getByRole('button',{name,exact:true})
  const title = page.getByLabel('Object name',{exact:true})
  const seek = page.locator('.timeline .seekable input')
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/stage-engine/#costa-tour')
  await title.waitFor()
  await seek.fill('1500')
  await expect(page.locator('.view-label')).toContainText('1.50',{timeout:30000})
  const frame = await page.locator('.stage iframe').elementHandle().then(el=>el.contentFrame())
  await frame.evaluate(() => {
    function count(value) {
      if (typeof value === 'string') return value.length > 1000 ? value.length : 0
      return value && typeof value === 'object' ? Object.values(value).reduce((n,v)=>n+count(v),0) : 0
    }
    addEventListener('message', ({data:d}) => {
      const edit = ['props','propsPatch'].includes(d?.kind)
      if (d?.kind) parent.postMessage({probe:d.method ?? d.kind, id:d.id,
        bytes: edit ? new TextEncoder().encode(JSON.stringify(d)).length : 0,
        glb: edit ? count(d) : 0}, '*')
    })
  })
  const reset = () => page.evaluate(() => { window.validations = 0; window.messages = [] })
  const loops = Number(process.env.CYCLES || 10)
  for (const [label,input] of [['rename',title],['transform',page.getByLabel('Position X',{exact:true})]]) {
    if (label === 'transform') await button('Auto-key').click()
    await reset()
    for (let i=0; i<loops; i++) {
      const prior = await input.inputValue()
      const value = label === 'rename' ? 'New title ' + i : String(i+12)
      await input.fill(value)
      await input.press('Enter')
      await expect(input).toBeEnabled({timeout:30000})
      await button('Undo').click()
      await expect(input).toHaveValue(prior,{timeout:30000})
      await button('Redo').click()
      await expect(input).toHaveValue(value,{timeout:30000})
    }
    const {validations,updates} = await page.evaluate(() => ({validations:window.validations,
      updates:window.messages.filter(m=>m.bytes)}))
    console.log(label, JSON.stringify({validations,bytes:updates.map(m=>m.bytes),glb:updates.reduce((n,m)=>n+m.glb,0),ms:updates.map(m=>m.elapsed)}))
    assert.equal(updates.length,3*loops)
    if (!process.env.BASELINE) {
      assert(updates.every(m=>m.probe==='propsPatch' && !m.glb && m.bytes<4096 && Number.isFinite(m.elapsed)))
      assert(validations<=loops)
    }
  }
  const readState = () => page.evaluate(async () => ({
    studio: await window.stageControl.execute('get_state'),
    storage: {...localStorage},
  }))
  const initial = await readState()
  const times = []
  for (let i=0; i<loops; i++) {
    await button('2D').click()
    await reset()
    await button('3D').click()
    await page.locator('.native-inspector').waitFor()
    const active = await page.evaluate(()=>Math.round(performance.now()-window.started))
    await expect(title).toBeEnabled({timeout:30000})
    await expect(title).toHaveValue('New title ' + (loops-1))
    await expect(seek).toHaveValue('1500')
    const row = await page.evaluate(()=>({ready:Math.round(performance.now()-window.started),commands:window.messages.map(m=>m.probe)}))
    times.push({active,...row})
    if (!process.env.BASELINE) assert(!row.commands.some(c=>['pause','flush','seek','load'].includes(c)))
  }
  console.log('returns',JSON.stringify(times))
  assert.deepEqual(await readState(), initial)
  if (!process.env.BASELINE) {
    const {scene, layer} = initial.studio.selection
    await page.evaluate(args => window.stageControl.execute('update_layer', args), {scene, layer, changes:{x:2}})
    await reset()
    await title.fill('After placement')
    await title.press('Enter')
    await expect.poll(() => page.evaluate(() => window.messages.filter(m=>m.bytes).map(m=>m.glb))).toEqual([0])
    await button('Undo').click()
    await expect(title).toHaveValue('New title ' + (loops-1))
    await button('Undo').click()
  }
  if (loops > 1) {
    await button('Undo').click()
    await expect(page.getByLabel('Position X',{exact:true})).toHaveValue(String(loops+10))
  }
} finally { await browser.close(); await server.close() }

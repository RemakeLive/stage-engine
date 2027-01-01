// From the repository root after scripts/assemble-3d.mjs. Pass MOTION_PACK
// to exercise the original fox and duck from Stage Assets' pack:motion.
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { readFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { BoxGeometry, Mesh, MeshStandardMaterial, AnimationClip, VectorKeyframeTrack } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { unzipSync } from 'three/addons/libs/fflate.module.js'

const out = 'test-results/model-animation/'
mkdirSync(out, { recursive: true })
const source = readFileSync(new URL('../src/Characters.vue', import.meta.url), 'utf8')
const blank = {
  version: 1, name: 'GLB motion', width: 960, height: 540, components: { Characters: { source } },
  scenes: [{ id:'main', duration:4000, start:'load', loop:true, layers:[{
    id:'objects', component:'Characters', props:{
      actors:[], objects:[], shots:[{ at:0, from:[0, .92, 6.6], to:[0, .32, 4], fov:32 }],
    },
  }] }],
}

// A custom authored GLB independent of any Stage asset repository.
async function customGLB() {
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend() }
  }
  const model = new Mesh(new BoxGeometry(.36,.32,.3),new MeshStandardMaterial({color:'#de6a3b'}))
  model.name = 'Block'
  model.position.y = .16
  const track = new VectorKeyframeTrack('Block.position', [0,.4,1], [0,.16,0, 0,.60,0, 0,.16,0])
  const animations = [new AnimationClip('bounce', 1, [track])]
  return Buffer.from(await new GLTFExporter().parseAsync(model,{binary:true,animations}))
}

const pack = process.env.MOTION_PACK && unzipSync(readFileSync(process.env.MOTION_PACK), {
  filter: file => /^animal-(fox|duck)\.motion\.glb$/.test(file.name),
})
const server = await preview({
  configFile: false, appType: 'mpa', base: '/stage-engine/', build: { outDir:'dist-playground' },
  preview: { host:'127.0.0.1', port:0 },
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/stage-engine/stage-3d/'
let browser
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader']})
  for (const mobile of [false,true]) await test(mobile)
} finally {
  await browser?.close()
  await server.close()
}

async function test(mobile) {
  const lang = mobile ? 'es' : 'en', label = (en,es) => mobile ? es : en
  const id = pack ? (mobile ? 'duck' : 'fox') : 'block'
  const bytes = pack ? Buffer.from(pack['animal-'+id+'.motion.glb']) : await customGLB()
  const context = await browser.newContext({
    locale:lang, hasTouch:mobile, isMobile:mobile, viewport:mobile ? {width:390,height:844} : {width:1360,height:840},
  })
  await context.route('https://remakelive.github.io/stage-assets/**', route => route.abort())
  const page = await context.newPage()
  page.setDefaultTimeout(18000)
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const button = (en,es) => page.getByRole('button',{name:label(en,es),exact:true})
  const input = (en,es) => page.getByLabel(label(en,es),{exact:true})
  const ready = () => page.locator('.scene-stage[aria-busy=false]').waitFor()
  const save = async (control,path) => {
    const [file] = await Promise.all([page.waitForEvent('download'),control.click()])
    await file.saveAs(out+path)
  }
  async function image(canvas) {
    const data = await canvas.evaluate(async el => {
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      return el.toDataURL()
    })
    assert.ok(data.length>1000)
    return createHash('sha256').update(data).digest('hex')
  }
  async function seek(ms) {
    await page.locator('.ruler input').evaluate((el,t)=>{
      el.value=String(t)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },ms)
    return image(page.locator('.viewport canvas'))
  }
  async function edit(field,value) {
    await field.fill(String(value))
    await field.press('Tab')
  }
  async function open(file) {
    await page.goto(base)
    if (mobile) await page.evaluate(()=>document.documentElement.dataset.theme='light')
    await page.locator('input[type=file]').setInputFiles(file)
    await ready()
  }
  try {
    await open({name:'blank.stage.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(blank))})
    await button('Add object','Añadir objeto').click()
    await input('Import GLB','Importar GLB').setInputFiles({name:id+'.glb', mimeType:'model/gltf-binary',buffer:bytes})
    const select = page.locator('#model-clip')
    await select.waitFor()
    assert.equal(await select.inputValue(),'')
    const bind = await seek(0)
    assert.equal(await seek(230),bind)
    if (mobile && pack) {
      await select.selectOption('1') // rest, with extras.loop=false
      assert.equal(await page.isChecked('#model-loop'),false)
      assert.equal(await seek(1650),await seek(2450))
    }
    const index = mobile && pack ? 2 : 0
    const name = pack ? 'walk' : 'bounce'
    await select.selectOption(String(index))
    assert.ok((await page.textContent('#model-clip option:checked')).includes(name))
    const first = await seek(130)
    assert.notEqual(first,await seek(415))
    assert.equal(first,await seek(130))
    await page.click('#model-hold')
    assert.equal(Number(await page.inputValue('#model-rate')),0)
    assert.equal(await seek(840),first)
    await page.click('#model-hold')
    await page.click('#model-reverse')
    assert.equal(await page.inputValue('#model-rate'),'-1')
    assert.equal(await seek(840),first)
    await page.uncheck('#model-enabled')
    assert.equal(await seek(840),bind)
    await page.click('#model-reset')
    assert.equal(await select.inputValue(),'')
    await seek(0)
    await select.selectOption(String(index))
    const x = input('Position X','Posición X')
    await edit(x,-.55)
    await button('Duplicate','Duplicar').click()
    await page.locator('.tree-row').nth(3).waitFor()
    await ready()
    await edit(x,.55)
    await edit(page.locator('#model-phase'),300)
    await edit(page.locator('#model-rate'),-1)
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
    await page.screenshot({path:out+lang+'.png'})
    const pair = await seek(140)
    const json = lang+'.stage.json'
    await save(button('Export Stage','Exportar Stage'),json)
    const objects = JSON.parse(readFileSync(out+json)).scenes[0].layers[0].props.objects
    assert.deepEqual(objects.map(o=>o.animation),[
      {clip:index,enabled:true,loop:true,rate:1,phaseMs:0},
      {clip:index,enabled:true,loop:true,rate:-1,phaseMs:300},
    ])
    assert.ok(objects.every(o=>o.glb===bytes.toString('base64')))
    await open(out+json)
    assert.equal(await seek(140),pair)
    const html = lang+'.html'
    await save(button('Export HTML','Exportar HTML'),html)
    await context.setOffline(true)
    await page.goto(pathToFileURL(out+html).href)
    await page.waitForFunction(()=>!!window.stage)
    await page.evaluate(()=>window.stage.pause())
    const canvas = page.frameLocator('iframe').first().locator('[aria-busy=false] canvas')
    await canvas.waitFor()
    async function offline(ms) {
      await page.evaluate(async t=>{window.stage.seek(t);await window.stage.whenRendered()},ms)
      return image(canvas)
    }
    const a = await offline(140)
    assert.notEqual(a,await offline(360))
    assert.equal(a,await offline(140))
    assert.equal(a,await offline(140+(pack ? mobile ? 840 : 952 : 1000)))
    assert.deepEqual(errors,[])
    console.log(lang,id,'static import, clip controls, independent copies, JSON and offline replay passed')
  } catch (error) {
    console.error(errors,(await page.locator('body').innerText()).slice(-480))
    await page.screenshot({path:out+lang+'-failure.png'})
    throw error
  } finally { await context.close() }
}

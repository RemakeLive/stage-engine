#!/usr/bin/env node
/** Render flap-cycle frames for stage-assets birds/insects with procedural life. */
import { chromium } from 'playwright'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const outDir = process.env.FLAP_OUT || '/opt/cursor/artifacts/flap-verify'
const assets = process.env.FLAP_ASSETS || '/tmp/stage-assets'
const animals = (process.env.FLAP_ANIMALS || 'butterfly,dragonfly,duck,chicken,seagull,pigeon,owl').split(',')
const times = [0, 100, 200, 300, 400, 500]

mkdirSync(outDir, { recursive: true })

const threePath = join(root, 'extensions/stage-characters/node_modules/three')
const loaderPath = join(threePath, 'examples/jsm/loaders/GLTFLoader.js')
const lifeSource = readFileSync(join(root, 'extensions/stage-characters/src/rig/procedural-life.ts'), 'utf8')
  // Strip TypeScript for the browser page: keep the runtime helpers we need via a tiny port.
  // Prefer importing the built logic by inlining a JS port that matches the shipped behavior.

const pageHtml = `<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#1a2230;overflow:hidden}
canvas{display:block;width:640px;height:400px}
</style></head>
<body>
<canvas id="c" width="640" height="400"></canvas>
<script type="importmap">
{
  "imports": {
    "three": "http://local/three/build/three.module.js",
    "three/addons/": "http://local/three/examples/jsm/"
  }
}
</script>
<script type="module">
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const TAU = Math.PI * 2
const wingName = /wing|ala|flap|arm|forearm|humerus|ulna|feather|penn|primar|secondar|aileron/i
const legName = /leg|thigh|shin|calf|foot|paw|ankle|femur|tibia|hind|rear/i
const leftWord = /left|izq|gauche/i
const rightWord = /right|der|droite/i

function sideScore(name, side) {
  const letter = side === 'left' ? 'l' : 'r'
  const word = side === 'left' ? leftWord : rightWord
  let score = 0
  if (word.test(name)) score += 3
  const sep = new RegExp('(?:^|[^a-z0-9])' + letter + '(?![a-z])|[._-]' + letter + '(?![a-z])', 'i')
  if (sep.test(name)) score += 2
  if (new RegExp('[a-z]' + letter.toUpperCase() + '(?![a-zA-Z])').test(name)) score += 2
  return score
}
function sideOf(name, localX = 0) {
  const left = sideScore(name, 'left'), right = sideScore(name, 'right')
  if (left !== right) return left > right ? -1 : 1
  if (Math.abs(localX) > 1e-5) return localX > 0 ? -1 : 1
  return 0
}
function localBounds(node) {
  node.updateWorldMatrix(true, true)
  const inv = node.matrixWorld.clone().invert()
  const box = new THREE.Box3()
  let found = false
  node.traverse(child => {
    if (!child.isMesh || !child.geometry) return
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox()
    if (!child.geometry.boundingBox) return
    const local = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld).applyMatrix4(inv)
    if (!found) { box.copy(local); found = true } else box.union(local)
  })
  return found ? box : undefined
}
function wingStanceFromBox(box) {
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  if (size.x >= size.y * 1.15 && center.y >= -size.y * 0.2) return 'spread'
  return 'folded'
}
function jointPivot(node, side, role) {
  const box = localBounds(node)
  if (!box || box.isEmpty()) return new THREE.Vector3()
  const size = box.getSize(new THREE.Vector3())
  const towardBody = side !== 0 ? side : (Math.abs(node.position.x) > 1e-5 ? -Math.sign(node.position.x) : -1)
  const x = towardBody < 0 ? box.min.x : box.max.x
  const y = role === 'wing' ? THREE.MathUtils.clamp(0, box.min.y, box.max.y) : box.max.y
  const z = (box.min.z + box.max.z) * 0.5
  const pivot = new THREE.Vector3(x, y, z)
  const span = Math.max(size.x, size.y, size.z, 1e-6)
  if (pivot.length() < span * 0.12) return new THREE.Vector3()
  return pivot
}
function flapStroke(seconds, amplitude, stance = 'folded') {
  const beat = Math.sin(seconds * TAU * 2.4)
  if (stance === 'spread') return beat * 0.55 * amplitude
  return (0.7 + beat * 0.45) * amplitude
}
function capture(node) {
  return { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() }
}
function restore(node, rest) {
  node.position.copy(rest.position); node.quaternion.copy(rest.quaternion); node.scale.copy(rest.scale)
}
function applyEuler(node, rest, euler, pivot) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, 'YXZ'))
  node.quaternion.copy(rest.quaternion).multiply(q)
  if (!pivot || pivot.lengthSq() < 1e-12) { node.position.copy(rest.position); return }
  const delta = pivot.clone().sub(pivot.clone().applyQuaternion(q))
  node.position.copy(rest.position).add(delta.applyQuaternion(rest.quaternion))
}
function classify(root) {
  const parts = [], driven = new Map()
  root.updateWorldMatrix(true, true)
  root.traverse(node => {
    if (node === root || !node.name) return
    const role = wingName.test(node.name) ? 'wing' : legName.test(node.name) ? 'leg' : undefined
    if (!role) return
    for (let p = node.parent; p; p = p.parent) if (driven.get(p) === role) return
    const side = sideOf(node.name, node.position.x)
    const box = localBounds(node)
    driven.set(node, role)
    parts.push({
      node, rest: capture(node), side, role,
      pivot: role === 'wing' ? jointPivot(node, side, role) : new THREE.Vector3(),
      stance: role === 'wing' && box ? wingStanceFromBox(box) : 'folded',
    })
  })
  return parts
}
function bindLife(root) {
  const parts = classify(root)
  const wings = parts.filter(p => p.role === 'wing')
  let active
  const reset = () => {
    if (!active) return
    active = undefined
    for (const part of parts) restore(part.node, part.rest)
  }
  return {
    parts: () => parts.map(p => ({ name: p.node.name, side: p.side, role: p.role, stance: p.stance, pivot: p.pivot.toArray() })),
    seek(life, time) {
      reset()
      if (!life) return
      active = life
      for (const part of parts) {
        part.rest.position.copy(part.node.position)
        part.rest.quaternion.copy(part.node.quaternion)
        part.rest.scale.copy(part.node.scale)
      }
      const seconds = time / 1000
      const amp = life.amplitude ?? 1
      for (const wing of wings) {
        const side = wing.side || (wing.node.position.x >= 0 ? -1 : 1)
        const stroke = flapStroke(seconds, amp, wing.stance)
        const pitch = wing.stance === 'folded' ? 0.08 * amp : 0
        applyEuler(wing.node, wing.rest, [pitch, 0, -side * stroke], wing.pivot)
      }
    },
  }
}

const canvas = document.getElementById('c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(640, 400, false)
renderer.setClearColor('#1a2230')
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(35, 640 / 400, 0.01, 50)
camera.position.set(0.55, 0.35, 0.85)
camera.lookAt(0, 0.12, 0)
scene.add(new THREE.AmbientLight(0xffffff, 0.7))
const key = new THREE.DirectionalLight(0xffffff, 1.1)
key.position.set(2, 4, 3); scene.add(key)
const fill = new THREE.DirectionalLight(0xa0c4ff, 0.35)
fill.position.set(-2, 1, -1); scene.add(fill)

let model, life
window.__ready = false
window.loadAnimal = async (b64) => {
  if (model) { scene.remove(model); model.traverse(o => { if (o.geometry) o.geometry.dispose() }) }
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '')
  model = gltf.scene
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const scale = 0.35 / Math.max(size.x, size.y, size.z, 1e-6)
  model.scale.setScalar(scale)
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
  scene.add(model)
  life = bindLife(model)
  window.__parts = life.parts()
  window.__ready = true
  return window.__parts
}
window.seek = (ms) => {
  life.seek({ mode: 'flap', amplitude: 1 }, ms)
  model.updateWorldMatrix(true, true)
  // Tip / body clearance: for each wing, check outer tip world X vs body midline.
  const tips = []
  for (const p of life.parts().filter(x => x.role === 'wing')) {
    const node = model.getObjectByName(p.name)
    const box = new THREE.Box3().setFromObject(node)
    tips.push({ name: p.name, side: p.side, minX: box.min.x, maxX: box.max.x, stance: p.stance })
  }
  renderer.render(scene, camera)
  return { tips, png: canvas.toDataURL('image/png') }
}
window.__boot = true
</script>
</body></html>`

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 640, height: 400 } })
await page.route('**/three/**', async route => {
  const url = new URL(route.request().url())
  const rel = url.pathname.replace(/^\/+three\//, '')
  const file = join(threePath, rel)
  if (!existsSync(file)) return route.fulfill({ status: 404, body: `missing ${rel}` })
  const body = readFileSync(file)
  const type = file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'
  return route.fulfill({ status: 200, contentType: type, body })
})
page.on('pageerror', err => console.error('pageerror', err.message))
page.on('console', msg => { if (msg.type() === 'error') console.error('console', msg.text()) })
await page.setContent(pageHtml, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__boot, null, { timeout: 60000 })

const summary = []
for (const animal of animals) {
  const path = join(assets, `animal-${animal}.glb`)
  if (!existsSync(path)) { summary.push({ animal, error: 'missing glb' }); continue }
  const b64 = readFileSync(path).toString('base64')
  const parts = await page.evaluate(async b64 => window.loadAnimal(b64), b64)
  const frames = []
  for (const t of times) {
    const shot = await page.evaluate(ms => window.seek(ms), t)
    const file = join(outDir, `${animal}-t${String(t).padStart(4, '0')}.png`)
    const png = Buffer.from(shot.png.split(',')[1], 'base64')
    writeFileSync(file, png)
    frames.push({ t, file, tips: shot.tips })
  }
  summary.push({ animal, parts, frames: frames.map(f => ({ t: f.t, file: f.file, tips: f.tips })) })
  console.log(animal, parts.filter(p => p.role === 'wing').map(p => `${p.name}:${p.stance}:pivot=${p.pivot.map(n => n.toFixed(3)).join(',')}`).join(' | '))
}

writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2))
await browser.close()
console.log('wrote', outDir)

#!/usr/bin/env node
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(pkg, '../..')
const outRoot = process.env.SHOWREEL_OUT || '/opt/cursor/artifacts/showreel-compare'
const assets = process.env.FLAP_ASSETS || '/tmp/stage-assets'
const width = Number(process.env.SHOWREEL_W || 1280)
const height = Number(process.env.SHOWREEL_H || 720)
// Peak storm + lightning peaks for storm seed 9 (~2860, ~6544, ~7493 ms).
const times = [1800, 2860, 4500, 6544, 7493, 8500, 9500]
const reportTimes = [2860, 6544, 8500]
const flapTimes = [0, 80, 160, 240, 320, 400]

mkdirSync(join(outRoot, 'before'), { recursive: true })
mkdirSync(join(outRoot, 'after'), { recursive: true })
mkdirSync(join(outRoot, 'flap'), { recursive: true })

function bundle() {
  const bun = process.env.BUN_BIN || (existsSync('/home/ubuntu/.bun/bin/bun') ? '/home/ubuntu/.bun/bin/bun' : 'bun')
  const cmd = `${JSON.stringify(bun)} build ${JSON.stringify(join(pkg, 'scripts/showreel-render-entry.ts'))} --outdir /tmp/showreel-bundle --target browser --format esm`
  const viaBash = spawnSync('bash', ['-lc', cmd], { encoding: 'utf8' })
  if (viaBash.status !== 0) {
    throw new Error(`bundle failed status=${viaBash.status}\nstdout=${viaBash.stdout}\nstderr=${viaBash.stderr}`)
  }
}

function b64(path) {
  if (!existsSync(path)) return undefined
  return readFileSync(path).toString('base64')
}

async function withPage(fn) {
  const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', err => console.error('pageerror', err.message))
  const html = `<!doctype html><html><body style="margin:0;background:#000">
<script type="module" src="http://local/bundle.js"></script>
</body></html>`
  await page.route('**/bundle.js', async route => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync('/tmp/showreel-bundle/showreel-render-entry.js') })
  })
  await page.setContent(html, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.renderShowreel && window.renderStormOnly), null, { timeout: 60000 })
  try { return await fn(page) } finally { await browser.close() }
}

function writeFrames(dir, frames, prefix) {
  const paths = []
  for (const frame of frames) {
    const file = join(dir, `${prefix}-t${String(frame.t).padStart(4, '0')}.png`)
    writeFileSync(file, Buffer.from(frame.png.split(',')[1], 'base64'))
    paths.push(file)
  }
  return paths
}

// --- AFTER (current tree) ---
bundle()
const sparrow = b64(join(assets, 'animal-sparrow.glb'))
const butterfly = b64(join(assets, 'animal-butterfly.glb'))
const after = await withPage(async page => {
  const storm = await page.evaluate(async ({ width, height, times }) =>
    window.renderStormOnly({ width, height, times, intensity: 1.35 }), { width, height, times })
  const show = await page.evaluate(async ({ width, height, times, birdGlb, insectGlb }) =>
    window.renderShowreel({ width, height, times, birdGlb, insectGlb }), {
    width, height, times, birdGlb: sparrow, insectGlb: butterfly,
  })
  return { storm, show }
})

const afterStorm = writeFrames(join(outRoot, 'after'), after.storm, 'storm')
const afterShow = writeFrames(join(outRoot, 'after'), after.show, 'show')
console.log('after storm', afterStorm.length, 'show', afterShow.length)

// --- BEFORE storm (c530441 storm.ts swapped in temporarily) ---
const stormPath = join(pkg, 'src/rig/storm.ts')
const stormBackup = '/tmp/storm.ts.after'
copyFileSync(stormPath, stormBackup)
try {
  const beforeStormSrc = spawnSync('git', ['show', 'c530441:extensions/stage-characters/src/rig/storm.ts'], {
    cwd: root, encoding: 'utf8', maxBuffer: 5_000_000,
  })
  if (beforeStormSrc.status !== 0) throw new Error(beforeStormSrc.stderr)
  writeFileSync(stormPath, beforeStormSrc.stdout)
  bundle()
  const before = await withPage(async page => page.evaluate(async ({ width, height, times }) =>
    window.renderStormOnly({ width, height, times, intensity: 1.35 }), { width, height, times }))
  writeFrames(join(outRoot, 'before'), before, 'storm')
  console.log('before storm', before.length)
} finally {
  copyFileSync(stormBackup, stormPath)
  bundle()
}

// Side-by-side contact sheets + mp4
function sheet(label, files, out) {
  const list = files.map(f => `-i ${JSON.stringify(f)}`).join(' ')
  const n = files.length
  const filter = n <= 4
    ? `xstack=inputs=${n}:layout=${n === 4 ? '0_0|w0_0|0_h0|w0_h0' : n === 3 ? '0_0|w0_0|0_h0' : n === 2 ? '0_0|w0_0' : '0_0'}:fill=black@1`
    : `xstack=inputs=${n}:layout=${files.map((_, i) => `${(i % 4) * width}_${Math.floor(i / 4) * height}`).join('|')}:fill=black@1`
  const cmd = `ffmpeg -y ${list} -filter_complex "${filter}" ${JSON.stringify(out)}`
  const r = spawnSync('bash', ['-lc', cmd], { encoding: 'utf8' })
  if (r.status !== 0) console.error(label, r.stderr.slice(-500))
  else console.log('wrote', out)
}

sheet('after-storm', afterStorm.slice(0, 4), join(outRoot, 'after-storm-sheet.png'))
const beforeStorm = times.map(t => join(outRoot, 'before', `storm-t${String(t).padStart(4, '0')}.png`)).filter(existsSync)
sheet('before-storm', beforeStorm.slice(0, 4), join(outRoot, 'before-storm-sheet.png'))
sheet('after-show', afterShow.slice(0, 4), join(outRoot, 'after-show-sheet.png'))

// Pair before/after at matching times into an mp4 (~10s)
const pairs = []
for (const t of times) {
  const a = join(outRoot, 'before', `storm-t${String(t).padStart(4, '0')}.png`)
  const b = join(outRoot, 'after', `storm-t${String(t).padStart(4, '0')}.png`)
  if (existsSync(a) && existsSync(b)) {
    const pair = join(outRoot, `pair-t${String(t).padStart(4, '0')}.png`)
    spawnSync('bash', ['-lc', `ffmpeg -y -i ${JSON.stringify(a)} -i ${JSON.stringify(b)} -filter_complex hstack ${JSON.stringify(pair)}`], { encoding: 'utf8' })
    pairs.push(pair)
  }
}
if (pairs.length) {
  // Hold each pair ~1.4s → ~10s
  const listFile = join(outRoot, 'pairs.txt')
  writeFileSync(listFile, pairs.map(p => `file '${p}'\nduration 1.4`).join('\n') + `\nfile '${pairs.at(-1)}'\n`)
  const mp4 = join(outRoot, 'storm-before-after.mp4')
  const r = spawnSync('bash', ['-lc', `ffmpeg -y -f concat -safe 0 -i ${JSON.stringify(listFile)} -vf fps=30,format=yuv420p -movflags +faststart ${JSON.stringify(mp4)}`], { encoding: 'utf8' })
  if (r.status !== 0) console.error(r.stderr.slice(-800))
  else console.log('wrote', mp4)
}

// Also encode after showreel sequence as mp4
if (afterShow.length) {
  const listFile = join(outRoot, 'show.txt')
  writeFileSync(listFile, afterShow.map(p => `file '${p}'\nduration 1.4`).join('\n') + `\nfile '${afterShow.at(-1)}'\n`)
  const mp4 = join(outRoot, 'showreel-after.mp4')
  spawnSync('bash', ['-lc', `ffmpeg -y -f concat -safe 0 -i ${JSON.stringify(listFile)} -vf fps=30,format=yuv420p -movflags +faststart ${JSON.stringify(mp4)}`], { encoding: 'utf8' })
  console.log('wrote', mp4)
}

writeFileSync(join(outRoot, 'manifest.json'), JSON.stringify({ width, height, times, afterStorm, afterShow, beforeStorm, pairs }, null, 2))
console.log('done', outRoot)

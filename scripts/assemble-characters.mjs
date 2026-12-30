// The two builds are deliberately separate. This is a deployment-only composition.
import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'

const site = 'dist-playground'
const characters = site + '/characters'
await rm(characters, { recursive: true, force: true })
await cp('extensions/stage-characters/dist', characters, { recursive: true })
await mkdir(characters + '/studio', { recursive: true })
const html = await readFile(site + '/index.html', 'utf8')
const route = html.replace('<head>', '<head>\n  <meta name="stage-module" data-name="stage-characters" content="../stage-module.mjs">\n  <base href="../../">')
// The module meta URL is resolved against location.href, not the base element.
await writeFile(characters + '/studio/index.html', route)

// A stable public entry for Stage 3D without copying the extension assets.
await mkdir(site + '/stage-3d', { recursive: true })
const editor = await readFile(characters + '/index.html', 'utf8')
await writeFile(site + '/stage-3d/index.html', '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=../characters/?view=scene"><title>Stage 3D</title><a href="../characters/?view=scene">Open Stage 3D</a>')
// Keep the rig editor itself unchanged and opt-in.
if (!editor.includes('assets/')) throw new Error('Missing Characters editor bundle')

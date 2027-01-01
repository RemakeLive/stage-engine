import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.dirname(import.meta.dirname)
await mkdir(path.join(root, '.tmp'), { recursive: true })
// Inside the repository, so that the dependencies resolve without installing them again.
const consumer = await mkdtemp(path.join(root, '.tmp', 'package-'))
const installed = path.join(consumer, 'node_modules', '@remakelive', 'stage-engine')
await mkdir(installed, { recursive: true })
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const file = path.join(consumer, `remakelive-stage-engine-${version}.tgz`)
execFileSync('bun', ['pm', 'pack', '--ignore-scripts', '--destination', consumer], { cwd: root })
execFileSync('tar', ['-xzf', file, '-C', installed, '--strip-components=1'])
const names = execFileSync('tar', ['-tzf', file], { encoding: 'utf8' }).trim().split('\n').map(name => name.slice('package/'.length))
// The README doubles as the handbook index in an installed package.
const readme = await readFile(path.join(installed, 'README.md'), 'utf8')
for (const [, target] of readme.matchAll(/\]\((?!https?:)([^)#]+)(?:#[^)]*)?\)/g)) {
  assert(names.includes(target), 'README target missing from package: ' + target)
}
assert(names.filter(name => name.startsWith('docs/')).every(name => /^docs\/[^/]+\.md$/.test(name)))
for (const name of names.filter(name => name.endsWith('.d.ts'))) {
  const map = JSON.parse(await readFile(path.join(installed, name + '.map'), 'utf8'))
  for (const source of map.sources) assert(names.includes(path.posix.join(path.posix.dirname(name), source)), source)
}
const { exports, bin } = JSON.parse(await readFile(path.join(installed, 'package.json'), 'utf8'))
for (const entry of Object.values(exports)) for (const file of Object.values(entry)) assert(names.includes(file.slice(2)), `${file} is missing`)

await writeFile(path.join(consumer, 'package.json'), '{"type":"module"}\n')
// Run the published executable from a consumer's directory, including its lazy build imports.
const cli = path.join(installed, bin['stage-engine'])
assert.match(await readFile(cli, 'utf8'), /^#!\/usr\/bin\/env node/)
const runCli = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: consumer, encoding: 'utf8' })
assert.equal(runCli('--version').trim(), version)
runCli('new', 'scene.json')
assert.deepEqual(JSON.parse(runCli('validate', 'scene.json')), { ok: true, scenes: 1 })
const output = JSON.parse(runCli('build', 'scene.json', 'scene.html'))
assert.equal(output.bytes, (await readFile(path.join(consumer, 'scene.html'))).length)
assert.match(await readFile(path.join(consumer, 'scene.html'), 'utf8'), /"modules":\{\}/)
const project = JSON.parse(await readFile(path.join(consumer, 'scene.json'), 'utf8'))
const source = `<script setup>import { animate } from 'animejs'\nconst ready = !!animate</script><template>{{ ready }}</template>`
project.components.jellyfish = { source }
project.scenes[0].layers.push({ id: 'jellyfish', component: 'jellyfish' })
await writeFile(path.join(consumer, 'jellyfish.json'), JSON.stringify(project))
runCli('build', 'jellyfish.json', 'jellyfish.html')
assert.match(await readFile(path.join(consumer, 'jellyfish.html'), 'utf8'), /"modules":\{"animejs":/)
project.components.jellyfish.source = source.replace("'animejs'", "'unknown-package'")
await writeFile(path.join(consumer, 'unknown.json'), JSON.stringify(project))
assert.throws(() => execFileSync(process.execPath, [cli, 'build', 'unknown.json', 'unknown.html'], { cwd: consumer, stdio: 'pipe' }),
  /jellyfish: cannot resolve "unknown-package"/)

await writeFile(path.join(consumer, 'index.mts'), `
import assert from 'node:assert/strict'
import { editDocument } from '@remakelive/stage-engine/control'
import { enter, type StageDocument } from '@remakelive/stage-engine'
import { createNodeCompiler } from '@remakelive/stage-engine/compiler/node'
import { createCompiler, createWorkerCompiler } from '@remakelive/stage-engine/compiler'
import { exportHtml } from '@remakelive/stage-engine/export'
import { createPlayer, mountStage, type StagePlayer } from '@remakelive/stage-engine/player'
import { useLayer } from '@remakelive/stage-engine/component'
import { importTikTools } from '@remakelive/stage-engine/tiktools'
const document: StageDocument = {
  version: 1, width: 100, height: 100, components: { a: { source: '<template><b class="flex">Hi</b></template>' } },
  scenes: [{ id: 'main', start: 'load', layers: [{ id: 'a', component: 'a', motions: [enter('fade')] }] }],
}
const target = { scene: 'main', layer: 'a' }
assert.throws(() => editDocument(document, 'set_sequence', { scenes: {} }), /argumentos.scenes/)
assert.throws(() => editDocument(document, 'remove_motion', { ...target, index: 'length' }), /argumentos.index/)
assert.throws(() => editDocument(document, 'update_layer', { ...target, changes: { x: NaN } }), /finito/)
assert.throws(() => editDocument(document, 'update_layer', { ...target, changes: { props: 'text' } }), /changes.props/)
const html: string = exportHtml(await (await createNodeCompiler()).compile(document))
if (!html.includes('display: flex') && !html.includes('display:flex')) throw new Error('The styles are missing')
const player: StagePlayer | undefined = undefined
console.log(html.length > 1000, [createCompiler, createWorkerCompiler, createPlayer, mountStage, useLayer, importTikTools].every(item => typeof item === 'function'), player)
`)
const tsc = path.join(root, 'node_modules/ts-native/bin/tsc')
execFileSync(process.execPath, [tsc, '--ignoreConfig', '--strict', '--skipLibCheck', '--target', 'ES2022', '--module', 'NodeNext', '--types', 'node', '--typeRoots', path.join(root, 'node_modules/@types'), path.join(consumer, 'index.mts')], { cwd: consumer, stdio: 'inherit' })
assert.equal(execFileSync(process.execPath, [path.join(consumer, 'index.mjs')], { cwd: consumer, encoding: 'utf8' }).trim(), 'true true undefined')
console.log(`Package checks passed (${names.length} files)`)

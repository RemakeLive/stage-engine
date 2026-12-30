import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { createNodeCompiler } from '../../../dist/compiler-node.js'
import { exportHtml } from '../../../dist/export.js'
import { linkModule } from '../../../dist/compiler.js'

const source = await readFile(new URL('../dist/stage-module.mjs', import.meta.url), 'utf8')
assert.deepEqual(linkModule(source).imports, [])
const component = await readFile(new URL('../src/Characters.vue', import.meta.url), 'utf8')
const document = {
  version: 1, name: 'Characters smoke', width: 640, height: 360,
  components: { Characters: { source: component } },
  scenes: [{ id: 'main', duration: 1200, start: 'load', loop: true, layers: [{
    id: 'cast', name: 'Cast', component: 'Characters', props: {
      actors: [{ id: 'block', look: { kind: 'minecraft' }, cues: [{ play: 'run', at: 0 }] },
        { id: 'avatar', look: { kind: 'roblox', rig: 'R15' }, cues: [{ play: 'wave', at: 0 }] }],
      shots: [{ at: 0, from: [0, 4, 25], to: [0, 2, 0] }],
    },
  }] }],
}
const compiler = await createNodeCompiler()
await assert.rejects(compiler.compile(document), /cannot resolve "stage-characters"/)
const bundle = await compiler.compile(document, { modules: { 'stage-characters': source } })
assert.deepEqual(Object.keys(bundle.modules), ['stage-characters'])
const html = exportHtml(bundle)
assert.ok(html.includes('stage-characters'))
await writeFile(new URL('../dist/sample.stage.json', import.meta.url), JSON.stringify(document))
await writeFile(new URL('../dist/sample.html', import.meta.url), html)
console.log('Missing-module diagnostic, explicit registration and portable HTML passed')

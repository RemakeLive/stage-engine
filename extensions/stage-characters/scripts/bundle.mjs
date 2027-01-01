import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const { outputFiles } = await build({
  entryPoints: ['src/rig/index.ts'],
  bundle: true,
  minify: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'inline',
})
const notices = await Promise.all(
  ['three', 'blockrig', 'skinview-utils'].map((name) =>
    readFile('node_modules/' + name + '/LICENSE', 'utf8'),
  ),
)

notices.unshift(await readFile('LICENSE', 'utf8'))
const ui = await Promise.all(
  ['@lucide/vue', '@fontsource-variable/hanken-grotesk', '@fontsource-variable/jetbrains-mono', 'vue'].map(
    (name) => readFile('node_modules/' + name + '/LICENSE', 'utf8'),
  ),
)

// Package the trusted adapter once. The browser exports only this program,
// even for local JSON files, without downloading either compiler.
const { createNodeCompiler } = await import('../../../dist/compiler-node.js')
const compiler = await createNodeCompiler()
const source = await readFile('src/Characters.vue', 'utf8')
const moduleSource = '/*!\n' + notices.join('\n') + '\n*/\n' + outputFiles[0].text
const { components, modules } = await compiler.compile(
  {
    version: 1,
    width: 1920,
    height: 1080,
    components: { Characters: { source } },
    scenes: [{ id: 'main', start: 'load', layers: [{ id: 'scene', component: 'Characters' }] }],
  },
  { modules: { 'stage-characters': moduleSource } },
)
await writeFile('src/player.generated.ts', 'export default ' + JSON.stringify({ components, modules }) + '\n')
await writeFile('public/NOTICES.txt', notices.concat(ui).join('\n'))

// The Studio build precedes this optional package in CI. Ship the player module
// separately from the editor controls so only the former can enter an export.
await writeFile('public/studio-player.json', JSON.stringify({ moduleSource }))
await build({
  entryPoints: ['src/native-viewport.ts'],
  outfile: 'public/studio-viewport.js',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  banner: { js: '/*!\n' + notices.join('\n') + '\n*/' },
})

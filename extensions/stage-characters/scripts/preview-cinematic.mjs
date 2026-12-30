import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createNodeCompiler } from '../../../dist/compiler-node.js'
import { exportHtml } from '../../../dist/export.js'

const prefix = process.argv[2] ?? 'dist/last-signal'
const { outputFiles } = await build({
  entryPoints: ['src/cinematic-document.ts'], bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{
    name: 'source-component',
    setup(builder) {
      builder.onResolve({ filter: /\?raw$/ }, args => ({ path: resolve(args.resolveDir, args.path.slice(0, -4)), namespace: 'source-component' }))
      builder.onLoad({ filter: /.*/, namespace: 'source-component' }, async args => ({ loader: 'text', contents: await readFile(args.path, 'utf8') }))
    },
  }],
})
const { cinematicDocument } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const project = cinematicDocument()
const source = await readFile('dist/stage-module.mjs', 'utf8')
const compiler = await createNodeCompiler()
const bundle = await compiler.compile(project, { modules: { 'stage-characters': source } })
await writeFile(prefix + '.stage.json', JSON.stringify(project, null, 2))
await writeFile(prefix + '.html', exportHtml(bundle))
console.log('Compiled editable Stage document and offline HTML:', prefix)

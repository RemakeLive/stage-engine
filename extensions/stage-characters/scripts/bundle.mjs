import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const { outputFiles } = await build({
  entryPoints: ['src/rig/index.ts'], bundle: true, minify: true, write: false,
  format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'inline',
})
const notices = await Promise.all(['three', 'blockrig', 'skinview-utils'].map(name => readFile('node_modules/' + name + '/LICENSE', 'utf8')))
await writeFile('dist/stage-module.mjs', '/*!\n' + notices.join('\n') + '\n*/\n' + outputFiles[0].text)

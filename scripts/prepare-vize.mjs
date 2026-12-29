// The playground uses SFC compilation, diagnostic locations and template parsing. Leave the
// complete upstream package available for Node, development and SDK consumers.
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = new URL(import.meta.resolve('@vizejs/wasm/vize_vitrine_bg.wasm'))
const output = new URL('../.tmp/vize/', import.meta.url)
await mkdir(output, { recursive: true })
const binary = await WebAssembly.compile(await readFile(source))
const keep = ['compileSfc', 'parseSfc', 'parseTemplate']
// Retain the runtime ABI along with the functions used by the compiler.
// Binaryen treats the presence of 'root' as a marker and only accepts true.
const graph = WebAssembly.Module.exports(binary).map(({ name, kind }) => {
  const entry = { name, export: name }
  if (kind !== 'function' || name.startsWith('__') || keep.includes(name)) entry.root = true
  return entry
})
const graphFile = new URL('exports.json', output)
await writeFile(graphFile, JSON.stringify(graph))
const prune = new URL('bin/wasm-metadce', import.meta.resolve('binaryen'))
const target = new URL('vize_vitrine_bg.wasm', output)
execFileSync(process.execPath, [
  fileURLToPath(prune), fileURLToPath(source), '--all-features',
  '--graph-file=' + fileURLToPath(graphFile), '-o', fileURLToPath(target),
], { stdio: ['ignore', 'ignore', 'inherit'] })

const reduced = await WebAssembly.compile(await readFile(target))
const retained = WebAssembly.Module.exports(reduced).map(item => item.name)
for (const name of keep) {
  if (!retained.includes(name)) throw new Error(`Missing Vize export: ${name}`)
}

// Keep the original wasm-bindgen loader next to the smaller binary so Vite
// hashes it normally for both the editor worker and the embedded editor.
for (const file of ['index.js', 'vize_vitrine.js']) {
  await copyFile(new URL(file, source), new URL(file, output))
}

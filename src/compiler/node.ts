import { readFile } from 'node:fs/promises'
import { createCompiler, type StageCompiler } from './index.ts'

/** `createCompiler` for Node.js, where the binaries are read from `node_modules`. */
export async function createNodeCompiler(): Promise<StageCompiler> {
  const read = async (specifier: string) => new Uint8Array(await readFile(new URL(import.meta.resolve(specifier))))
  return createCompiler({
    wasm: {
      vize: await read('@vizejs/wasm/vize_vitrine_bg.wasm'),
      windrust: await read('@windrust/wasm/module.wasm'),
    },
  })
}

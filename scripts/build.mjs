import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { generate } from './generate.mjs'

await rm('dist', { recursive: true, force: true })
await generate()
await build({
  entryPoints: {
    index: 'src/index.ts',
    player: 'src/player/index.ts',
    component: 'src/component.ts',
    compiler: 'src/compiler/index.ts',
    'compiler-node': 'src/compiler/node.ts',
    'compiler-worker': 'src/compiler/worker.ts',
    export: 'src/export.ts',
    control: 'src/control/index.ts',
    cli: 'src/cli.ts',
    tiktools: 'src/adapters/tiktools.ts',
  },
  outdir: 'dist', bundle: true, splitting: true, format: 'esm', target: 'es2022', packages: 'external', chunkNames: 'shared/[name]-[hash]',
})
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' })

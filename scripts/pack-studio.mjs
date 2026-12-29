import { copyFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'

function run(args, cwd = '.') {
  const result = spawnSync('bun', args, { cwd, stdio: 'inherit', env: { ...process.env, VITE_STAGE_STATIC: '1' } })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(['run', 'build:playground'])
await copyFile('LICENSE', 'dist-playground/LICENSE')
await writeFile('dist-playground/package.json', JSON.stringify({
  name: '@remakelive/stage-studio', version: '0.1.2', license: 'MIT',
  files: ['index.html', 'engine.html', 'assets', 'thumbnails', 'stage.svg'],
}, null, 2))
run(['pm', 'pack', '--destination', '..'], 'dist-playground')

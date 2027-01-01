// Test-only fixture. The editor build and the Pages workflow never fetch this
// checkout. Use the same pinned revision locally and in CI, even before rollout.
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, cp, rm } from 'node:fs/promises'

const revision = 'eb5089e53e64f4d4d629103dedb010f1a846976c'
await mkdir('.tmp', { recursive: true })
const cwd = await mkdtemp('.tmp/stage-assets-')
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
try {
  run('git', 'init', '-q')
  run('git', 'remote', 'add', 'origin', 'https://github.com/RemakeLive/stage-assets.git')
  run('git', 'sparse-checkout', 'set', 'examples', 'scripts')
  run('git', 'fetch', '--no-tags', '--depth=1', '--filter=blob:none', 'origin', revision)
  run('git', 'checkout', '--detach', revision)
  run('bun', 'ci')
  run('bun', 'run', 'build:2d')
  await cp(cwd + '/dist/api/v2', '.tmp/catalog/dist/api/v2', { recursive: true })
} finally {
  await rm(cwd, { recursive: true, force: true })
}

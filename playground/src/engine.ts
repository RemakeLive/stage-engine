import { createWorkerCompiler } from '../../src/compiler/client.ts'
import { createPlayer } from '../../src/player/index.ts'
import { loadExample } from './examples.ts'

// Compatibility entry point for the old standalone URL. No host-provided scripts.
async function open() {
  const compiler = createWorkerCompiler(
    new Worker(new URL('../../src/compiler/worker.ts', import.meta.url), { type: 'module' }),
  )
  try {
    const { document: project } = await loadExample('engine', AbortSignal.timeout(90000))
    const { default: anime } = await import('../../node_modules/animejs/dist/bundles/anime.esm.min.js?raw')
    const bundle = await compiler.compile(project, { modules: { animejs: anime } })
    document.title = project.name ?? 'Stage Engine'
    document.body.replaceChildren()
    document.body.style.backgroundColor = '#3d91ff'
    const stage = await createPlayer(document.body, bundle)
    Object.assign(globalThis, { stage })
  } finally {
    compiler.dispose()
  }
}
void open().catch(() => {
  const retry = document.createElement('button')
  retry.textContent = navigator.language.startsWith('es') ? 'Reintentar' : 'Retry'
  retry.onclick = () => location.reload()
  document.body.replaceChildren(retry)
})

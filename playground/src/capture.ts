import { createWorkerCompiler } from '../../src/compiler/client.ts'
import type { Scene, StageBundle, StageDocument } from '../../src/index.ts'
import { createPlayer, type IsolatedPlayer } from '../../src/player/index.ts'
import { restorePosition, restTime, type Position } from './position.ts'

export interface CaptureRequest {
  bundle: StageBundle
  position: Position
  /** Sequence sampling also moves scenes that opened when playback started. */
  clockAutomatic?: true
  audio?: boolean
}

let player: IsolatedPlayer | undefined
let failures: string[] = []
let automatic: Scene[] = []
let openAutomatic = new Set<string>()

async function stageFailures(paint = true) {
  if (!paint) await player?.flush()
  else {
    try { await player?.whenRendered() }
    catch (error) {
      if (!failures.length) throw error
    }
  }
  return failures.splice(0)
}

let sample: ((start: number, samples: number) => string) | undefined

async function renderStage({ bundle, position, clockAutomatic, audio }: CaptureRequest) {
  sample = audio ? await (await import('./capture-audio.ts')).captureAudio(bundle.document) : undefined
  failures = []
  automatic = clockAutomatic ? bundle.document.scenes.filter(scene => scene.start === 'load') : []
  openAutomatic = new Set(automatic.map(scene => scene.id))
  player?.dispose()
  player = await createPlayer(document.body, { ...bundle, document: { ...bundle.document } }, {
    autoplay: false,
    onError: ({ scene, layer, message }) => failures.push(`${scene}/${layer}: ${message}`),
  })
  restorePosition(player, bundle.document, position)
  return stageFailures(false)
}

async function stageSeek(time: number) {
  if (!player) throw new Error('The capture player has not been initialized')
  player.seek(time)
  for (const scene of automatic) {
    const duration = scene.duration
    if (!scene.loop && duration != null && time >= duration) {
      if (openAutomatic.delete(scene.id)) player.hide(scene.id, { immediate: true })
      continue
    }
    if (!openAutomatic.has(scene.id)) {
      player.show(scene.id)
      openAutomatic.add(scene.id)
    }
    player.seek(scene.loop && duration ? time % duration : time, scene.id)
  }
  return stageFailures(false)
}

/** Pictures of the playground: every block on its own and the most telling instant of every example. */
async function thumbnails() {
  const [{ blocks }, { examples, loadExample }, { default: anime }] = await Promise.all([
    import('../../examples/blocks/index.ts'), import('./examples.ts'), import('../../node_modules/animejs/dist/bundles/anime.esm.min.js?raw'),
  ])
  const pictures: Record<string, { document: StageDocument; scene: string; time?: number; step?: number; also?: string }> = {}
  for (const [name, { source, styles, layer }] of Object.entries(blocks)) {
    const full = layer.width === 1920 && layer.height === 1080
    const width = full ? 1920 : name === 'ticker' ? 900 : Math.max(layer.width + 100, (layer.height + 100) * 16 / 9)
    const height = width * 9 / 16
    pictures[`block-${name}`] = {
      scene: 'main', time: name === 'goal' ? 3000 : undefined,
      document: {
        version: 1, width, height, background: '#3d4b63', styles, components: { [name]: { source } },
        scenes: [{ id: 'main', start: 'load', layers: [{ ...layer, id: name, component: name, ...(!full && { ...(name === 'ticker' && { width: 900 }), x: name === 'ticker' ? 0 : (width - layer.width) / 2, y: (height - layer.height) / 2 }) }] }],
      },
    }
  }
  const moments: Record<string, [scene: string, time?: number, step?: number, also?: string]> = { engine: ['engine', 2700], bridge: ['crossing', 8050], impact: ['arena', 2800], music: ['session', 3000], animation: ['name', 2300], overlay: ['alert', undefined, 0, 'live'], presentation: ['cover', 3000], webgl: ['volcano', 19200], yoru: ['main', 13500], nadir: ['expedition', 6000] }
  for (const name of Object.keys(examples)) {
    const { document } = await loadExample(name)
    const [scene, time, step, also] = moments[name]!
    const preview = { ...document }
    if (name === 'overlay') preview.background = '#3d4b63'
    // The gallery crops to 16:9. Keep the motor's original aspect ratio in the player.
    if (name === 'engine') preview.height = preview.width * 9 / 16
    if (name === 'bridge') {
      // Crop the centre of the original portrait instead of stretching the actors.
      preview.height = 608
      preview.scenes = document.scenes.map(row => ({ ...row,
        layers: row.layers.map(layer => ({ ...layer, height: document.height, y: (preview.height - document.height) / 2 })),
      }))
    }
    pictures[`example-${name}`] = { document: preview, scene, time, step, also }
  }
  const compiler = createWorkerCompiler(new Worker(new URL('../../src/compiler/worker.ts', import.meta.url), { type: 'module' }))
  return {
    names: Object.keys(pictures),
    async render(name: string) {
      const { document, scene: id, time, step = 0, also } = pictures[name]!
      const bundle = await compiler.compile(document, { modules: { animejs: anime } })
      const scene = document.scenes.find(row => row.id === id)!
      const at = { scene: id, time: time ?? restTime(scene), data: {} }
      return renderStage({ bundle, position: document.sequence ? { current: { ...at, step }, open: [] } : { current: null, open: [...(also ? [{ scene: also, time: 4000, data: {} }] : []), at] } })
    },
  }
}

let ready: ReturnType<typeof thumbnails> | undefined
const prepared = () => (ready ??= thumbnails())
Object.assign(globalThis, {
  renderStage,
  stageSeek,
  stageFailures,
  stageAudio: (start: number, samples: number) => sample?.(start, samples),
  ...(import.meta.env.DEV && { listThumbnails: async () => (await prepared()).names, renderThumbnail: async (name: string) => (await prepared()).render(name) }),
})

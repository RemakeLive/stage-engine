import type { Scene, StageBundle } from '../../src/index.ts'
import { createPlayer, type IsolatedPlayer } from '../../src/player/index.ts'
import { restorePosition, type Position } from './position.ts'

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

Object.assign(globalThis, {
  renderStage,
  stageSeek,
  stageFailures,
  stageAudio: (start: number, samples: number) => sample?.(start, samples),
})

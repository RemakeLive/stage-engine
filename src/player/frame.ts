import type { StageBundle } from '../core/types.ts'
import { hitLayer } from './hit.ts'
import { mountStage } from './stage.ts'
import type { Placement, PlayerCall, PlayerOptions, StagePlayer } from './types.ts'

export type FrameRequest =
  | { kind: 'load'; bundle: StageBundle; options: PlayerOptions; then?: PlayerCall[] }
  | { kind: 'placement'; scene: string; layer: string; placement: Placement }
  | { kind: 'hit'; x: number; y: number }
  | ({ kind: 'call' } & PlayerCall)

export type FrameReply =
  | { kind: 'ready' }
  | { kind: 'loaded'; error?: string }
  | { kind: 'event'; type: string; detail: unknown }
  | { kind: 'key'; key: string }

const types = ['enter', 'leave', 'loop', 'step', 'end', 'state', 'message', 'error'] as const
const post = (reply: FrameReply) => parent.postMessage(reply, '*')
let player: StagePlayer | undefined
let scenes: StageBundle['document']['scenes'] = []

addEventListener('message', ({ source, data, ports }: MessageEvent<FrameRequest>) => {
  if (source !== parent) return
  if (data.kind === 'load') {
    let error: string | undefined
    try {
      player?.dispose()
      player = mountStage(document.body, data.bundle, { ...data.options, fit: 'none' })
      scenes = data.bundle.document.scenes
      for (const type of types) player.on(type, detail => post({ kind: 'event', type, detail }))
      for (const { method, args } of data.then ?? []) (player[method] as (...args: unknown[]) => void)(...args)
      post({ kind: 'event', type: 'state', detail: player.state })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'loaded', error })
  } else if (data.kind === 'placement' && ports[0]) {
    const layer = scenes.find(row => row.id === data.scene)?.layers.find(row => row.id === data.layer)
    try {
      if (player && layer) {
        // The director holds this frame's private layer object. Update it for
        // future mounts as well as every currently visible instance.
        Object.assign(layer, data.placement)
        player.place(data.scene, data.layer, data.placement)
      }
      ports[0].postMessage(!!player && !!layer)
    } catch {
      ports[0].postMessage(false)
    }
  } else if (data.kind === 'hit' && ports[0]) {
    try {
      ports[0].postMessage(player && hitLayer(player.element, data.x, data.y))
    } catch {
      ports[0].postMessage(undefined)
    }
  } else if (data.kind === 'call') {
    try {
      (player?.[data.method] as ((...args: unknown[]) => void) | undefined)?.(...data.args)
    } catch (failure) {
      post({ kind: 'event', type: 'error', detail: { scene: '', layer: '', message: String(failure) } })
    }
  }
})
addEventListener('keydown', event => {
  const [target] = event.composedPath()
  if (!(target instanceof HTMLElement && target.closest('input, textarea, select, button, a, [contenteditable]'))) post({ kind: 'key', key: event.key })
})
post({ kind: 'ready' })

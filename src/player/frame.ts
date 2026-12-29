import type { StageBundle } from '../core/types.ts'
import { hitLayer } from './hit.ts'
import { mountStage } from './stage.ts'
import type { Placement, PlacementPlayer, PlayerCall, PlayerOptions } from './types.ts'

export type FrameRequest =
  | { kind: 'load'; revision: number; bundle: StageBundle; options: PlayerOptions; then?: PlayerCall[] }
  | { kind: 'placement'; revision: number; id: number; scene: string; layer: string; placement: Placement }
  | { kind: 'hit'; x: number; y: number }
  | ({ kind: 'call'; revision: number } & PlayerCall)

export type FrameReply =
  | { kind: 'ready' }
  | { kind: 'loaded'; revision: number; error?: string }
  | { kind: 'placed'; revision: number; id: number; error?: string }
  | { kind: 'event'; revision: number; type: string; detail: unknown }
  | { kind: 'key'; key: string }

const types = ['enter', 'leave', 'loop', 'step', 'end', 'state', 'message', 'error', 'sceneInputs'] as const
const post = (reply: FrameReply) => parent.postMessage(reply, '*')
let player: PlacementPlayer | undefined
let activeRevision = 0

addEventListener('message', async ({ source, data, ports }: MessageEvent<FrameRequest>) => {
  if (source !== parent) return
  if (data.kind === 'load') {
    const { revision } = data
    let error: string | undefined
    try {
      player?.dispose()
      player = mountStage(document.body, data.bundle, { ...data.options, fit: 'none' })
      for (const type of types) player.on(type, detail => post({ kind: 'event', revision, type, detail }))
      for (const { method, args } of data.then ?? []) (player[method] as (...args: unknown[]) => void)(...args)
      activeRevision = revision
      post({ kind: 'event', revision, type: 'state', detail: player.state })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'loaded', revision, error })
  } else if (data.kind === 'placement') {
    const { revision, id, scene, layer, placement } = data
    let error: string | undefined
    try {
      if (!player || revision !== activeRevision) throw new Error('Replaced by another document')
      await player.setPlacement(scene, layer, placement)
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'placed', revision, id, error })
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
      post({ kind: 'event', revision: data.revision, type: 'error', detail: { scene: '', layer: '', message: String(failure) } })
    }
  }
})
addEventListener('keydown', event => {
  const [target] = event.composedPath()
  if (!(target instanceof HTMLElement && target.closest('input, textarea, select, button, a, [contenteditable]'))) post({ kind: 'key', key: event.key })
})
post({ kind: 'ready' })

import { rendered } from './rendered.ts'
import type { Layer, StageBundle } from '../core/types.ts'
import { hitLayer, layerObjects } from './hit.ts'
import { hasInteractiveKeyTarget } from './keyboard.ts'
import { mountStage } from './stage.ts'
import type { Placement, PlacementPlayer, PlayerCall, PlayerOptions } from './types.ts'

export type AcknowledgedCall =
  | { kind: 'placement'; scene: string; layer: string; placement: Placement }
  | { kind: 'props'; scene: string; layer: string; props: NonNullable<Layer['props']>; preview: boolean }
  | { kind: 'flush' }
  | { kind: 'rendered'; timeout: number }

export type FrameRequest =
  | { kind: 'load'; revision: number; bundle: StageBundle; options: PlayerOptions; then?: PlayerCall[] }
  | (AcknowledgedCall & { revision: number; id: number })
  | { kind: 'cancelRender'; revision: number; id: number }
  | { kind: 'hit'; x: number; y: number }
  | { kind: 'objects'; scene: string; layer: string; run: number }
  | ({ kind: 'call'; revision: number } & PlayerCall)

export type FrameReply =
  | { kind: 'ready' }
  | { kind: 'loaded'; revision: number; error?: string }
  | { kind: 'acknowledged'; revision: number; id: number; error?: string }
  | { kind: 'event'; revision: number; type: string; detail: unknown }
  | { kind: 'key'; key: string }

const types = ['enter', 'leave', 'loop', 'step', 'end', 'state', 'message', 'sceneInputs', 'previewLoop', 'contentSizes'] as const
const post = (reply: FrameReply) => parent.postMessage(reply, '*')
let player: PlacementPlayer | undefined
let activeRevision = 0
// A seek and its render wait arrive in separate messages. Vue can report
// the failure synchronously or in a microtask before the next message.
let frame: { failure?: Error } = {}
const renders = new Map<number, AbortController>()
function invalidate() {
  for (const controller of renders.values()) controller.abort(new Error('Frame superseded'))
}

addEventListener('message', async ({ source, data, ports }: MessageEvent<FrameRequest>) => {
  if (source !== parent) return
  if (data.kind === 'cancelRender') {
    if (data.revision === activeRevision) renders.get(data.id)?.abort()
    return
  }
  if (data.kind === 'load' || data.kind === 'call' || data.kind === 'placement' || data.kind === 'props') invalidate()
  if (data.kind === 'load') {
    const { revision } = data
    let error: string | undefined
    try {
      player?.dispose()
      const current: typeof frame = {}
      frame = current
      player = mountStage(document.body, data.bundle, {
        ...data.options, fit: 'none',
        onError: detail => {
          if (frame !== current) return
          current.failure ??= new Error(detail.scene + '/' + detail.layer + ': ' + detail.message)
          for (const controller of renders.values()) controller.abort(current.failure)
          post({ kind: 'event', revision, type: 'error', detail })
        },
      })
      for (const type of types) player.on(type, detail => post({ kind: 'event', revision, type, detail }))
      for (const { method, args } of data.then ?? []) (player[method] as (...args: unknown[]) => void)(...args)
      activeRevision = revision
      post({ kind: 'event', revision, type: 'state', detail: player.state })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'loaded', revision, error })
  } else if (data.kind === 'placement' || data.kind === 'props' || data.kind === 'flush' || data.kind === 'rendered') {
    const { revision, id } = data
    let error: string | undefined
    try {
      if (!player || revision !== activeRevision) throw new Error('Replaced by another document')
      if (data.kind === 'rendered') {
        if (frame.failure) throw frame.failure
        const controller = new AbortController()
        renders.set(id, controller)
        try { await rendered(player.element, data.timeout, controller.signal) }
        finally { renders.delete(id) }
      }
      if (data.kind === 'placement') await player.setPlacement(data.scene, data.layer, data.placement)
      if (data.kind === 'props') await player.setProps(data.scene, data.layer, data.props, data.preview)
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'acknowledged', revision, id, error })
  } else if ((data.kind === 'hit' || data.kind === 'objects') && ports[0]) {
    try {
      ports[0].postMessage(player && (data.kind === 'hit' ? hitLayer(player.element, data.x, data.y)
        : layerObjects(player.element, data.scene, data.layer, data.run)))
    } catch {
      ports[0].postMessage(undefined)
    }
  } else if (data.kind === 'call') {
    try {
      if (frame.failure && ['seek', 'play', 'next', 'previous', 'goTo', 'show', 'hide', 'signal'].includes(data.method)) {
        frame.failure = undefined
      }
      (player?.[data.method] as ((...args: unknown[]) => void) | undefined)?.(...data.args)
    } catch (failure) {
      post({ kind: 'event', revision: data.revision, type: 'error', detail: { scene: '', layer: '', message: String(failure) } })
    }
  }
})
addEventListener('keydown', event => {
  if (!event.defaultPrevented && !hasInteractiveKeyTarget(event)) post({ kind: 'key', key: event.key })
})
post({ kind: 'ready' })

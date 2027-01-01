import { nextTick } from 'vue'
import { applyPropsPatch, type Change } from './props-patch.ts'
import { rendered } from './rendered.ts'
import type { Layer, StageBundle } from '../core/types.ts'
import { hitLayer, layerObjects } from './hit.ts'
import { hasInteractiveKeyTarget } from './keyboard.ts'
import { createStage } from './stage.ts'
import type { Placement, PlayerCall, PlayerOptions } from './types.ts'

export type AcknowledgedCall =
  | { kind: 'placement'; scene: string; layer: string; placement: Placement }
  | { kind: 'propsPatch'; scene: string; layer: string; base: number; patch: Change }
  | { kind: 'props'; scene: string; layer: string; props: NonNullable<Layer['props']>; preview: boolean }
  | { kind: 'visibility'; hidden: boolean }
  | { kind: 'flush' }
  | { kind: 'rendered'; timeout: number }

export type FrameRequest =
  | { kind: 'hostFrame'; revision: number }
  | { kind: 'load'; revision: number; hidden: boolean; bundle: StageBundle; options: PlayerOptions; then?: PlayerCall[] }
  | (AcknowledgedCall & { revision: number; id: number })
  | { kind: 'cancelRender'; revision: number; id: number }
  | { kind: 'hit'; x: number; y: number }
  | { kind: 'objects'; scene: string; layer: string; run: number }
  | ({ kind: 'call'; revision: number } & PlayerCall)

export type FrameReply =
  | { kind: 'requestFrame'; revision: number }
  | { kind: 'ready' }
  | { kind: 'loaded'; revision: number; error?: string }
  | { kind: 'acknowledged'; revision: number; id: number; error?: string }
  | { kind: 'event'; revision: number; type: string; detail: unknown }
  | { kind: 'key'; key: string }

const types = ['enter', 'leave', 'loop', 'step', 'end', 'state', 'message', 'sceneInputs', 'previewLoop', 'contentSizes'] as const
const post = (reply: FrameReply) => parent.postMessage(reply, '*')
let player: ReturnType<typeof createStage> | undefined
let activeRevision = 0
let propsVersion = 0
// A renderer can replace its canvas during Vue's post-flush effects, then
// decode assets asynchronously. Only wait for busy canvas roots. Hidden
// iframes may receive no animation frames, so observe the readiness signal.
let reveal: AbortController | undefined
function waitForCanvases(root: HTMLElement, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const observer = new MutationObserver(check)
    const timer = setTimeout(() => finish(new Error('Timed out waiting for the composition canvas')), 10_000)
    function finish(error?: Error) {
      clearTimeout(timer)
      observer.disconnect()
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve()
    }
    function cancel() { finish(signal.reason) }
    function check() {
      observer.disconnect()
      for (const layer of root.querySelectorAll('[data-layer]')) {
        const shadow = layer.shadowRoot
        if (!shadow?.querySelector('.stage-root > [aria-busy="true"] canvas')) continue
        // Recheck all active layers on readiness or scene replacement.
        observer.observe(shadow, { subtree: true, childList: true, attributeFilter: ['aria-busy'] })
        observer.observe(root, { subtree: true, childList: true })
        return
      }
      finish()
    }
    signal.addEventListener('abort', cancel, { once: true })
    check()
  })
}

const renders = new Map<number, AbortController>()
function invalidate() {
  for (const controller of renders.values()) controller.abort(new Error('Frame superseded'))
}

addEventListener('message', async ({ source, data, ports }: MessageEvent<FrameRequest>) => {
  if (source !== parent) return
  if (data.kind === 'hostFrame') {
    if (data.revision === activeRevision) player?.hostFrame()
    return
  }
  if (data.kind === 'cancelRender') {
    if (data.revision === activeRevision) renders.get(data.id)?.abort()
    return
  }
  if (data.kind === 'visibility' || data.kind === 'load') reveal?.abort(new Error('Frame superseded'))
  if (data.kind === 'visibility' || data.kind === 'load' || data.kind === 'call' || data.kind === 'placement' || data.kind === 'propsPatch' || data.kind === 'props') invalidate()
  if (data.kind === 'load') {
    const { revision } = data
    let error: string | undefined
    try {
      player?.dispose()
      player = createStage(document.body, data.bundle, {
        ...data.options, fit: 'none',
        onError: detail => post({ kind: 'event', revision, type: 'error', detail }),
      }, data.hidden, () => post({ kind: 'requestFrame', revision }))
      for (const type of types) player.on(type, detail => post({ kind: 'event', revision, type, detail }))
      for (const { method, args } of data.then ?? []) (player[method] as (...args: unknown[]) => void)(...args)
      activeRevision = revision
      propsVersion = 0
      post({ kind: 'event', revision, type: 'state', detail: player.state })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    post({ kind: 'loaded', revision, error })
  } else if (data.kind === 'placement' || data.kind === 'propsPatch' || data.kind === 'props' || data.kind === 'visibility' || data.kind === 'flush' || data.kind === 'rendered') {
    const { revision, id } = data
    let error: string | undefined
    try {
      if (!player || revision !== activeRevision) throw new Error('Replaced by another document')
      if (data.kind === 'visibility') {
        player.setHidden(data.hidden)
        if (!data.hidden) {
          const controller = reveal = new AbortController()
          try {
            await nextTick()
            await waitForCanvases(player.element, controller.signal)
          } finally {
            if (reveal === controller) reveal = undefined
            if (!controller.signal.aborted) player.finishReveal()
          }
        }
      }
      if (data.kind === 'rendered') {
        const failure = player.renderFailure
        if (failure) throw failure
        const controller = new AbortController()
        renders.set(id, controller)
        const off = player.on('error', e => controller.abort(new Error(e.scene + '/' + e.layer + ': ' + e.message)))
        try { await rendered(player.element, data.timeout, controller.signal) }
        finally { off(); renders.delete(id) }
      }
      if (data.kind === 'placement') await player.setPlacement(data.scene, data.layer, data.placement)
      if (data.kind === 'props' || data.kind === 'propsPatch') {
        if (data.kind === 'propsPatch' && data.base !== propsVersion) throw Error('Stale props patch')
        const preview = data.kind === 'props' && data.preview
        const props = data.kind === 'props' ? data.props
          : applyPropsPatch(player.committedProps(data.scene, data.layer), data.patch)
        // A preview never becomes the base for a later edit. If applying a
        // commit fails, its id will not match the last successful host ack.
        if (!preview) propsVersion = id
        await player.setProps(data.scene, data.layer, props, preview)
      }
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

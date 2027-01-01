import { propsPatch } from './props-patch.ts'
import type { Layer } from '../core/types.ts'
import { audioMixer } from './audio.ts'
import type { StageBundle, StageState } from '../core/types.ts'
import { Events } from './events.ts'
import { fitElement } from './fit.ts'
import runtime from './frame.generated.ts'
import type { AcknowledgedCall, FrameReply, FrameRequest } from './frame.ts'
import type { LayerFailure, PlacementPlayer, PlayerCall, PlayerEvents, PlayerOptions } from './types.ts'

export interface IsolatedOptions extends PlayerOptions {
  /** Origins from which components may load images, fonts, media and data. None by default. */
  origins?: string[]
  title?: string
  /** Receives layer errors during the initial load as well as during playback. */
  onError?: (failure: LayerFailure) => void
}

export interface IsolatedPlayer extends PlacementPlayer {
  /** Update an immutable snapshot relative to the last acknowledged commit. */
  updateProps(scene: string, layer: string, before: NonNullable<Layer['props']>, after: NonNullable<Layer['props']>): Promise<void>
  /** Suspend view updates while another visible surface presents the same clock. */
  setCompositionHidden(hidden: boolean): Promise<void>
  /** Waits for the frame to process earlier calls and publish their events. */
  flush(): Promise<void>
  /** After a paused seek, wait for paint, fonts, images and aria-busy renderers. */
  whenRendered(options?: { timeout?: number; signal?: AbortSignal }): Promise<void>
}

export function framePolicy(origins: string[] = []) {
  for (const origin of origins) {
    if (new URL(origin).origin !== origin) throw new Error(`"${origin}" is not an origin such as https://example.com`)
  }
  const list = origins.join(' ')
  const media = `data: blob: ${list}`.trim()
  return `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; img-src ${media}; font-src ${media}; media-src ${media}; connect-src ${list || "'none'"}; base-uri 'none'; form-action 'none'`
}

const source = (origins?: string[]) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${framePolicy(origins)}"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color-scheme:normal}</style><body><script>${runtime}\n//# sourceURL=stage-engine/frame.js</script>`

/**
 * Displays a bundle in a sandboxed iframe with an opaque origin. Its viewport has the size of the document,
 * so `vw` and `vh` always refer to the canvas.
 */
export async function createPlayer(container: HTMLElement, bundle: StageBundle, options: IsolatedOptions = {}): Promise<IsolatedPlayer> {
  return isolatedPlayer(container, bundle, options, false)
}

// Only Studio supplies owned plain bundles. SDK callers can use reactive proxies.
export function createStudioPlayer(container: HTMLElement, bundle: StageBundle, options: IsolatedOptions) {
  return isolatedPlayer(container, bundle, options, true)
}

async function isolatedPlayer(container: HTMLElement, bundle: StageBundle, options: IsolatedOptions, plain: boolean): Promise<IsolatedPlayer> {
  const { origins, title = bundle.document.name ?? 'Stage', fit = 'contain', onError, ...rest } = options
  const events = new Events()
  const mixer = audioMixer(events, options.audioOrigins)
  const iframe = document.createElement('iframe')
  iframe.sandbox.add('allow-scripts')
  iframe.referrerPolicy = 'no-referrer'
  iframe.title = title
  iframe.style.cssText = `position:absolute;left:0;top:0;border:0;transform-origin:0 0;color-scheme:normal;pointer-events:${options.interactive ? 'auto' : 'none'}`
  iframe.srcdoc = source(origins)
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative'

  let state: StageState = {
    playing: rest.autoplay ?? true, ended: false, rate: rest.rate ?? 1, time: 0, duration: null,
    index: -1, scene: null, step: 0, steps: 0, active: [], queued: 0,
  }
  let revision = 0
  let hidden = false
  let hostFrame = 0
  function cancelHostFrame() {
    cancelAnimationFrame(hostFrame)
    hostFrame = 0
  }
  let requestId = 0
  let propsVersion = 0
  let lastWrite = 0
  // References only. A delta is valid exclusively against the immutable
  // snapshot acknowledged for this particular scene and layer.
  const bases = new Map<string, object>()
  const address = (scene: string, layer: string) => JSON.stringify([scene, layer])
  let settle: ((error?: string) => void) | undefined
  const acknowledgments = new Map<number, (error?: string) => void>()
  let ready = () => {}
  const opened = new Promise<void>(resolve => { ready = resolve })
  const post = (request: FrameRequest) => iframe.contentWindow?.postMessage(request, '*')

  function receive({ source, data }: MessageEvent<FrameReply>) {
    if (source !== iframe.contentWindow) return
    // Earlier documents can still have events and acknowledgements queued on this iframe.
    if ((data.kind === 'loaded' || data.kind === 'acknowledged' || data.kind === 'event') && data.revision !== revision) return
    if (data.kind === 'requestFrame') {
      // One outstanding wake-up at most, and none while paused or idle.
      if (data.revision === revision) hostFrame ||= requestAnimationFrame(() => {
        hostFrame = 0
        post({ kind: 'hostFrame', revision })
      })
    } else if (data.kind === 'ready') ready()
    else if (data.kind === 'loaded') settle?.(data.error)
    else if (data.kind === 'acknowledged') {
      const complete = acknowledgments.get(data.id)
      acknowledgments.delete(data.id)
      complete?.(data.error)
    } else if (data.kind === 'key') iframe.dispatchEvent(new KeyboardEvent('keydown', { key: data.key, bubbles: true, cancelable: true }))
    else if (data.kind === 'event') {
      if (data.type === 'state') {
        state = data.detail as StageState
        mixer.sync(state)
      } else if (data.type === 'previewLoop') mixer.reset(data.detail as number)
      else if (data.type === 'error') onError?.(data.detail as LayerFailure)
      events.emit(data.type as keyof PlayerEvents, data.detail as never)
    }
  }

  function cancelAcknowledgments(error: string) {
    for (const complete of acknowledgments.values()) complete(error)
    acknowledgments.clear()
  }

  function load(next: StageBundle, then?: PlayerCall[]) {
    settle?.('Replaced by another document')
    cancelAcknowledgments('Replaced by another document')
    cancelHostFrame()
    revision++
    propsVersion = lastWrite = 0
    bases.clear()
    for (const scene of next.document.scenes) for (const layer of scene.layers) {
      if (layer.props) bases.set(address(scene.id, layer.id), layer.props)
    }
    return new Promise<void>((resolve, reject) => {
      settle = error => {
        settle = undefined
        if (error === undefined) resolve()
        else reject(new Error(error))
      }
      frame.resize(next.document.width, next.document.height)
      mixer.load(next)
      const scenes = next.document.scenes.map(({ audio, ...scene }) => scene)
      const visual = { ...next, document: { ...next.document, scenes } }
      post({ kind: 'load', revision, hidden, bundle: plain ? visual : JSON.parse(JSON.stringify(visual)), options: { ...rest, autoplay: state.playing, rate: state.rate }, then })
    })
  }

  let closed = false
  function dispose() {
    if (closed) return
    closed = true
    cancelHostFrame()
    window.removeEventListener('message', receive)
    settle?.('The player was closed')
    cancelAcknowledgments('The player was closed')
    bases.clear()
    mixer.dispose()
    frame.dispose()
    iframe.remove()
  }

  const call = (method: Extract<FrameRequest, { kind: 'call' }>['method']) => (...args: unknown[]) => {
    if (closed) throw new Error('The player was closed')
    post({ kind: 'call', revision, method, args })
  }
  async function acknowledge(request: AcknowledgedCall, signal?: AbortSignal, snapshot?: object) {
    signal?.throwIfAborted()
    if (closed) throw new Error('The player was closed')
    const target = iframe.contentWindow
    if (!iframe.isConnected || !target) throw new Error('The player iframe is disconnected')
    const id = ++requestId
    if (request.kind === 'propsPatch' || (request.kind === 'props' && !request.preview)) {
      lastWrite = id
      bases.delete(address(request.scene, request.layer))
    }
    return new Promise<void>((resolve, reject) => {
      target.postMessage({ ...request, revision, id } satisfies FrameRequest, '*')
      const abort = () => {
        acknowledgments.delete(id)
        post({ kind: 'cancelRender', revision, id })
        reject(signal!.reason)
      }
      signal?.addEventListener('abort', abort, { once: true })
      acknowledgments.set(id, error => {
        if (error === undefined && (request.kind === 'propsPatch' || (request.kind === 'props' && !request.preview))) {
          const key = address(request.scene, request.layer)
          if (id > propsVersion && snapshot) bases.set(key, snapshot)
          else bases.delete(key)
          propsVersion = Math.max(propsVersion, id)
        }
        signal?.removeEventListener('abort', abort)
        if (error === undefined) resolve()
        else reject(new Error(error))
      })
    })
  }
  window.addEventListener('message', receive)
  container.append(iframe)
  const frame = fitElement(container, iframe, fit)
  try {
    await opened
    await load(bundle)
  } catch (error) {
    dispose()
    throw error
  }
  return {
    element: iframe,
    get state() { return state },
    enableAudio: () => {
      if (closed) throw new Error('The player was closed')
      return mixer.enableAudio()
    },
    setVolume: value => {
      if (closed) throw new Error('The player was closed')
      mixer.setVolume(value)
    },
    play: call('play'),
    pause: call('pause'),
    seek(time, scene) { mixer.reset(); call('seek')(time, scene) },
    place: call('place'),
    setPlacement: (scene, layer, placement) => acknowledge({ kind: 'placement', scene, layer, placement: { ...placement } }),
    setProps: (scene, layer, props, preview = false) => acknowledge({ kind: 'props', scene, layer, props, preview }),
    async updateProps(scene, layer, before, after) {
      const documentRevision = revision
      const full = () => acknowledge({ kind: 'props', scene, layer, props: after, preview: false }, undefined, after)
      // Full writes issued before an earlier ack must stay in FIFO order.
      if (lastWrite !== propsVersion || before !== bases.get(address(scene, layer))) return full()
      const version = requestId + 1
      try {
        await acknowledge({ kind: 'propsPatch', scene, layer, base: propsVersion, patch: propsPatch(before, after) }, undefined, after)
      } catch (error) {
        if (lastWrite !== version || revision !== documentRevision || !(error instanceof Error) || error.message !== 'Stale props patch') throw error
        await full()
      }
    },
    setCompositionHidden(value) {
      hidden = value
      return acknowledge({ kind: 'visibility', hidden })
    },
    flush: () => acknowledge({ kind: 'flush' }),
    async whenRendered({ timeout = 20_000, signal } = {}) {
      if (hidden) throw new Error('Cannot wait for rendering while the composition is hidden')
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 2_147_483_647) throw new RangeError('Invalid render timeout')
      await acknowledge({ kind: 'rendered', timeout }, signal)
    },
    setRate: call('setRate'),
    setPreviewRange: call('setPreviewRange'),
    next: call('next'),
    previous: call('previous'),
    goTo: call('goTo'),
    show: call('show'),
    hide: call('hide'),
    signal: call('signal'),
    load: (next, then) => {
      if (closed) throw new Error('The player was closed')
      return load(next, then)
    },
    on: (type, listener) => events.on(type, listener),
    dispose,
  }
}

import { layoutFor, layoutScene } from '../core/layout.ts'
import { Director, layerClock } from '../core/director.ts'
import { audioMixer } from './audio.ts'
import type { Json, Layer, Scene, StageBundle, StageState } from '../core/types.ts'
import { Events } from './events.ts'
import { fitElement } from './fit.ts'
import { LayerView, type Playback } from './layer.ts'
import { createModules } from './modules.ts'
import { createStyles } from './styles.ts'
import type { LayerFailure, Placement, PlacementPlayer, PlaybackRange, PlayerOptions } from './types.ts'

export interface StageOptions extends PlayerOptions {
  /** CSP nonce for the compiled scripts and styles. */
  nonce?: string
  /** Report errors even while the first set of layers is mounting. */
  onError?: (failure: LayerFailure) => void
}

interface FramePlayer extends PlacementPlayer {
  setHidden(value: boolean): void
  finishReveal(): void
  hostFrame(): void
  committedProps(scene: string, id: string): NonNullable<Layer['props']>
}

interface RunView {
  failures?: Map<string, { error: Error; time?: number }>
  element: HTMLElement
  layers: Map<string, LayerView | null>
  observer?: ResizeObserver
  sizes?: Map<string, { width: number; height: number }>
}

/**
 * Displays a bundle inside the current page. Components run with the permissions of the page:
 * use `createPlayer` when the source is not yours.
 */
export function mountStage(container: HTMLElement, bundle: StageBundle, options: StageOptions = {}): PlacementPlayer {
  return createStage(container, bundle, options)
}

// Only the isolated frame can hand scheduling to its visible host. The
// Director, scene inputs and audio events remain on the same timeline.
export function createStage(container: HTMLElement, bundle: StageBundle, options: StageOptions,
  hidden = false, requestHostFrame?: () => void): FramePlayer {
  const { autoplay = true, fit = 'contain', reducedMotion = 'auto', interactive = false, nonce } = options
  const events = new Events()
  if (options.onError) events.on('error', options.onError)
  const mixer = audioMixer(events, options.audioOrigins)
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const element = document.createElement('div')
  element.style.cssText = `position:absolute;left:0;top:0;overflow:hidden;transform-origin:0 0;container-type:size;pointer-events:${interactive ? 'auto' : 'none'}`
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative'
  container.append(element)
  const frame = fitElement(container, element, fit)

  let views = new Map<number, RunView>()
  const observed = new WeakMap<Element, string>()
  const placements = new Map<string, Map<string, Placement>>()
  const overrides = new Map<string, Map<string, NonNullable<Layer['props']>>>()
  let director: Director
  let component: ReturnType<typeof createModules> | undefined
  let styles: ReturnType<typeof createStyles> | undefined
  let playing = autoplay
  let rate = options.rate ?? 1
  let previewRange: PlaybackRange | null = null
  let last: number | undefined
  let request = 0
  let awaitingHost = false
  let revealing = false
  const pendingProps = new WeakMap<LayerView, NonNullable<Layer['props']>>()
  let state: StageState
  let closed = false

  function clear() {
    for (const { element, layers } of views.values()) {
      for (const view of layers.values()) view?.dispose()
      element.remove()
    }
    views = new Map()
  }

  // Resolve a fresh layout only when an intrinsic box changes. Concurrent
  // instances of the same scene can have different signal text and sizes.
  function reflow(view: RunView, scene: Scene) {
    const placed = placements.get(scene.id)
    const layers = scene.layers.map(layer => {
      const basis = placed?.get(layer.id)?.basis
      return basis ? { ...layoutFor(layer, bundle.document), ...basis, layouts: undefined } : layer
    })
    const projected = layoutScene({ ...scene, layers }, bundle.document, view.sizes)
    for (const row of projected.layers) {
      const saved = placed?.get(row.id)
      view.layers.get(row.id)?.place(saved && !saved.basis ? saved : { ...row, basis: saved?.basis })
    }
  }

  // One observer per run batches changes across labels, e.g. a late font.
  function observeContent(view: RunView, scene: Scene, key: number) {
    return new ResizeObserver(entries => {
      if (views.get(key) !== view) return
      const sizes = view.sizes ??= new Map()
      for (const entry of entries) {
        const id = observed.get(entry.target)!
        const box = entry.borderBoxSize[0]!
        sizes.set(id, { width: box.inlineSize, height: box.blockSize })
      }
      reflow(view, scene)
      if (options.trackSceneInputs) events.emit('contentSizes', { scene: scene.id, key, sizes: new Map(sizes) })
    })
  }

  function updateViews(jumped: boolean) {
    const playback: Playback = {
      playing: playing && !director.idle, rate, jumped,
      reduced: reducedMotion === 'reduce' || (reducedMotion === 'auto' && media.matches),
    }
    for (const [key, { element, layers }] of views) {
      if (director.runs.some(run => run.key === key)) continue
      for (const view of layers.values()) view?.dispose()
      element.remove()
      views.delete(key)
    }
    for (const run of director.runs) {
      let view = views.get(run.key)
      if (!view) {
        view = { element: document.createElement('div'), layers: new Map() }
        view.element.dataset.scene = run.scene.id
        view.element.dataset.run = String(run.key)
        view.element.style.cssText = 'position:absolute;inset:0;isolation:isolate;pointer-events:inherit'
        element.append(view.element)
        views.set(run.key, view)
      }
      const placed = placements.get(run.scene.id)
      let needsReflow = false
      run.scene.layers.forEach((layer, order) => {
        const clock = layerClock(run, layer)
        const current = view.layers.get(layer.id)
        if (!clock) {
          current?.dispose()
          view.failures?.delete(layer.id)
          view.layers.delete(layer.id)
          // Keep the last measured slot for timed layers until this run ends.
          return
        }
        // `null` marks a layer that failed, so that it is not tried again on every frame.
        if (current === null) return
        const previous = view.failures?.get(layer.id)
        if (previous?.time !== undefined && previous.time !== run.time) view.failures!.delete(layer.id)
        let mounted = current
        let mounting = !current
        const fail = (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          // Never let a disposed instance poison its replacement. A failed
          // mount stays failed until the layer leaves this particular run.
          const live = view.layers.get(layer.id)
          if (views.get(run.key) !== view || (live !== mounted && live !== null)) return
          const failures = view.failures ??= new Map()
          if (!failures.has(layer.id) || live === null) {
            failures.set(layer.id, {
              error: new Error(run.scene.id + '/' + layer.id + ': ' + message),
              time: mounting || live === null ? undefined : run.time,
            })
          }
          events.emit('error', { scene: run.scene.id, layer: layer.id, message })
        }
        try {
          if (!mounted) {
            const props = overrides.get(run.scene.id)?.get(layer.id)
            mounted = new LayerView(run, props ? { ...layer, props } : layer, {
              controls: bundle.components[layer.component]!.controls,
              document: bundle.document, component: component!(layer.component), styles: styles!.of(layer.component), fail,
              actions: {
                next: player.next, previous: player.previous, goTo: player.goTo, signal: player.signal,
                emit: (name, data = null) => events.emit('message', { scene: run.scene.id, layer: layer.id, name, data }),
              },
            }, clock, playback)
            const placement = placed?.get(layer.id)
            if (placement && !placement.basis) mounted.place(placement)
            mounted.element.style.zIndex = String(order)
            view.element.append(mounted.element)
            view.layers.set(layer.id, mounted)
            mounted.mount()
            if (layer.fitContent) {
              const source = bundle.document.scenes.find(row => row.id === run.scene.id)!
              const width = placement?.basis ? placement.basis.width : layoutFor(source.layers[order]!, bundle.document).width
              view.observer ??= observeContent(view, source, run.key)
              observed.set(mounted.fitContent(width ?? bundle.document.width, view.observer), layer.id)
            }
            needsReflow = true
            mounted.update(clock, { ...playback, jumped: jumped || clock.time > 50 })
            mounting = false
          } else {
            const pending = pendingProps.get(mounted)
            if (pending) {
              pendingProps.delete(mounted)
              void mounted.setProps(pending).catch(fail)
            }
            mounted.update(clock, playback)
          }
        } catch (error) {
          mounted?.element.remove()
          view.layers.set(layer.id, null)
          fail(error)
        }
      })
      if (needsReflow && (view.sizes?.size || (placed && [...placed.values()].some(row => row.basis)))) {
        reflow(view, bundle.document.scenes.find(row => row.id === run.scene.id)!)
      }
    }
  }

  function render(jumped = false, resetInputs = false, previewInstance?: number) {
    if (!hidden) updateViews(jumped)
    // Instance keys are only unique within a single Director.
    const previous = resetInputs ? undefined : state
    state = { ...director.state(), playing, rate }
    // The editor needs payloads only when instances enter/leave or the queue changes.
    if (options.trackSceneInputs && (!previous || previous.queued !== state.queued ||
      previous.active.length !== state.active.length ||
      state.active.some((run, i) => run.key !== previous.active[i]?.key))) {
      events.emit('sceneInputs', director.sceneInputs())
    }
    if (jumped) mixer.reset(previewInstance)
    if (previewInstance !== undefined) events.emit('previewLoop', previewInstance)
    mixer.sync(state)
    events.emit('state', state)
  }

  function tick(now: number) {
    request = 0
    // A hidden page stops producing frames. The stage waits with it instead of catching up.
    let jumped = false
    let previewInstance: number | undefined
    if (last !== undefined) {
      // A local RAF timestamp may slightly precede the last host wake-up.
      const elapsed = Math.max(0, Math.min(now - last, 1000)) * rate
      const time = state.time
      const range = previewRange
      // Director adds elapsed to the chapter clock before the sequence offset.
      // Allow for roundoff in that sum and in accumulated fractional frames.
      const delta = range ? time + elapsed - range.end : 0
      const tolerance = range ? 8 * Number.EPSILON * Math.max(range.end, elapsed) : 0
      if (range && (time < range.start || delta >= -tolerance)) {
        const overshoot = time >= range.start && time < range.end ? Math.max(0, delta) : 0
        // A slow frame can cross more than one loop boundary.
        const target = range.start + overshoot % (range.end - range.start)
        previewInstance = director.wrapPreview(range.end - target <= tolerance ? range.start : target, elapsed)
        jumped = true
      } else director.advance(elapsed)
    }
    last = now
    render(jumped, false, previewInstance)
    schedule()
  }

  function schedule() {
    if (!playing || director.idle) {
      last = undefined
      awaitingHost = false
    } else if ((hidden || revealing) && requestHostFrame) {
      if (!awaitingHost) {
        awaitingHost = true
        requestHostFrame()
      }
    } else request ||= requestAnimationFrame(tick)
  }

  function change(action: () => void, jumped = false) {
    if (closed) throw new Error('The player was closed')
    action()
    if (!playing) director.settle()
    render(jumped)
    schedule()
  }

  function sameArtifacts(next: StageBundle) {
    const modules = Object.keys(next.modules)
    if (modules.length !== Object.keys(bundle.modules).length) return false
    if (modules.some(name => bundle.modules[name] !== next.modules[name])) return false
    const ids = Object.keys(next.components)
    if (ids.length !== Object.keys(bundle.components).length) return false
    return ids.every(id => {
      const previous = bundle.components[id]
      const current = next.components[id]!
      return previous?.code === current.code && previous.css === current.css && previous.scopeId === current.scopeId
    })
  }

  function start(next: StageBundle) {
    const reuse = !!component && sameArtifacts(next)
    // The caller can edit and reload the same bundle. Keep the values used by the
    // stylesheets and lazy module resolver, sharing the scene and audio data.
    next = {
      ...next,
      document: { ...next.document },
      modules: reuse ? bundle.modules : { ...next.modules },
      // Controls belong to this load, even when the module factories and styles are reusable.
      components: Object.fromEntries(
        Object.entries(next.components).map(([id, artifact]) => [id, { ...artifact }]),
      ),
    }
    clear()
    placements.clear()
    previewRange = null
    overrides.clear()
    mixer.load(next)
    if (!reuse) {
      styles?.dispose()
      styles = createStyles(next, nonce)
      component = createModules(next, nonce)
    } else if (bundle.document.styles !== next.document.styles) {
      styles?.dispose()
      styles = createStyles(next, nonce)
    }
    bundle = next
    director = new Director({ ...bundle.document, scenes: bundle.document.scenes.map(scene => layoutScene(scene, bundle.document)) }, event => events.emit(event.type, event))
    frame.resize(bundle.document.width, bundle.document.height)
    element.style.background = bundle.document.background ?? 'transparent'
    last = undefined
    director.start()
    render(false, true)
    schedule()
  }

  const onPreference = () => { if (!closed) render() }
  const player: FramePlayer = {
    hostFrame() {
      if (awaitingHost && !closed) {
        awaitingHost = false
        tick(performance.now())
      }
    },
    setHidden(value) {
      if (closed || hidden === value) return
      hidden = value
      // The host keeps the iframe covered while canvas renderers initialize.
      revealing = !value
      cancelAnimationFrame(request)
      request = 0
      awaitingHost = false
      // Reconcile the last live views directly with the current runs. This
      // is a visual jump only, not a seek or reset of the audio mixer.
      if (!hidden) updateViews(true)
      schedule()
    },
    finishReveal() {
      if (closed || !revealing) return
      revealing = false
      awaitingHost = false
      schedule()
    },
    element,
    get state() { return state },
    committedProps(scene, id) {
      return overrides.get(scene)?.get(id) ?? bundle.document.scenes.find(s => s.id === scene)?.layers.find(l => l.id === id)?.props ?? {}
    },
    get renderFailure() {
      for (const view of views.values()) {
        if (view.failures?.size) return view.failures.values().next().value?.error
      }
    },
    enableAudio: () => {
      if (closed) throw new Error('The player was closed')
      return mixer.enableAudio()
    },
    setVolume: value => {
      if (closed) throw new Error('The player was closed')
      mixer.setVolume(value)
    },
    play() {
      const start = previewRange && (state.time < previewRange.start || state.time >= previewRange.end) ? previewRange.start : undefined
      change(() => {
        playing = true
        if (start !== undefined) director.seek(start)
        else if (director.ended) director.goTo(0)
      }, start !== undefined)
    },
    pause: () => change(() => { playing = false }),
    seek: (time, scene) => change(() => director.seek(time, scene), true),
    setPreviewRange(range) {
      if (closed) throw new Error('The player was closed')
      // A single looping scene has a finite preview window. Keep its live
      // instance across wraps without changing the public sequence duration.
      const order = bundle.document.sequence?.scenes
      const span = director.length ?? (order?.length === 1
        ? bundle.document.scenes.find(scene => scene.id === order[0])?.duration : null)
      if (range && (span == null || !Number.isFinite(range.start) || !Number.isFinite(range.end) ||
        range.start < 0 || range.end > span || range.end <= range.start)) {
        throw new RangeError('Invalid playback range')
      }
      previewRange = range && { ...range }
    },
    place(scene, id, placement) {
      if (closed) throw new Error('The player was closed')
      for (const run of director.runs) if (run.scene.id === scene) views.get(run.key)?.layers.get(id)?.place(placement)
    },
    async setProps(scene, id, props, preview = false) {
      if (closed) throw new Error('The player was closed')
      const layer = bundle.document.scenes.find(row => row.id === scene)?.layers.find(row => row.id === id)
      if (!layer) throw new Error('Unknown layer ' + scene + '/' + id)
      if (!preview) {
        const layers = overrides.get(scene) ?? new Map<string, NonNullable<Layer['props']>>()
        layers.set(id, props)
        overrides.set(scene, layers)
      }
      const updates: Promise<void>[] = []
      for (const run of director.runs) {
        if (run.scene.id !== scene) continue
        const view = views.get(run.key)?.layers.get(id)
        if (!view) continue
        if (hidden) pendingProps.set(view, props)
        else updates.push(view.setProps(props))
      }
      await Promise.all(updates)
    },
    async setPlacement(scene, id, placement) {
      if (closed) throw new Error('The player was closed')
      const layer = bundle.document.scenes.find(item => item.id === scene)?.layers.find(item => item.id === id)
      if (!layer) throw new Error(`There is no layer "${id}" in scene "${scene}"`)
      const saved = { ...placement }
      if (!saved.basis) player.place(scene, id, saved)
      const layers = placements.get(scene) ?? new Map<string, Placement>()
      layers.set(id, saved)
      placements.set(scene, layers)
      if (placement.basis) {
        const source = bundle.document.scenes.find(row => row.id === scene)!
        for (const run of director.runs) {
          const view = views.get(run.key)
          if (view && run.scene.id === scene) reflow(view, source)
        }
      }
    },
    setRate: value => change(() => {
      if (!(value > 0)) throw new RangeError('The rate must be greater than 0')
      rate = value
    }),
    next: () => change(() => director.next()),
    previous: () => change(() => director.previous()),
    goTo: (target, step) => change(() => director.goTo(target, step)),
    show: (scene, data) => change(() => director.show(scene, data)),
    hide: (scene, options) => change(() => director.hide(scene, options)),
    signal: (name, data?: Json, id?: string) => change(() => director.signal(name, data, id)),
    async load(next, then = []) {
      if (closed) throw new Error('The player was closed')
      start(next)
      for (const { method, args } of then) (player[method] as (...args: unknown[]) => void)(...args)
    },
    on: (type, listener) => events.on(type, listener),
    dispose() {
      if (closed) return
      closed = true
      cancelAnimationFrame(request)
      media.removeEventListener('change', onPreference)
      clear()
      styles?.dispose()
      mixer.dispose()
      frame.dispose()
      element.remove()
    },
  }
  start(bundle)
  media.addEventListener('change', onPreference)
  return player
}

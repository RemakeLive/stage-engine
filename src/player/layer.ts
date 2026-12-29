import { createApp, h, nextTick, shallowReactive, shallowRef, type ShallowRef, type App, type Component } from 'vue'
import { layerKey, stageKey, type LayerContext, type StageActions } from '../component.ts'
import { variantControls, variantFor } from '../core/variants.ts'
import { resolveProps } from '../core/data.ts'
import { sceneEnd, type Run } from '../core/director.ts'
import { timedMotions } from '../core/markers.ts'
import { createTracks, sampleTracks, type LayerClock, type TrackMap } from '../core/motion.ts'
import type { ComponentSource, Layer, StageBundle } from '../core/types.ts'
import { applyPose, type Pose } from './apply.ts'
import type { Placement } from './types.ts'

export interface Playback {
  playing: boolean
  rate: number
  reduced: boolean
  /** The time changed without going through the frames in between. */
  jumped: boolean
}

export interface LayerHost {
  document: StageBundle['document']
  component: Component
  controls?: ComponentSource['controls']
  styles: CSSStyleSheet[]
  actions: StageActions
  fail(error: unknown): void
}

type Writable<T> = { -readonly [K in keyof T]: T[K] }

function changesTargets(record: MutationRecord) {
  if (record.type === 'attributes') return true
  for (const nodes of [record.addedNodes, record.removedNodes]) {
    for (const node of nodes) {
      if (node instanceof Element && (node.hasAttribute('data-motion') || node.querySelector('[data-motion]'))) return true
    }
  }
  return false
}

/** One visible layer: a shadow root with its component and its motions. */
export class LayerView {
  readonly element = document.createElement('div')
  private root = document.createElement('div')
  private context: Writable<LayerContext>
  private tracks: TrackMap
  private app: App
  private settled = ''
  private iteration?: number
  private clock: LayerClock
  private channelClock?: ShallowRef<LayerClock>
  private playback: Playback
  private run: Run
  private layer: Layer
  private props: Record<string, unknown>
  private controls: ComponentSource['controls']
  private targets: Map<string, Array<HTMLElement | SVGElement>> | undefined
  private observer: MutationObserver | undefined
  private resize?: ResizeObserver

  constructor(run: Run, layer: Layer, host: LayerHost, clock: LayerClock, playback: Playback) {
    this.run = run
    this.clock = clock
    this.playback = playback
    this.layer = layer
    const { width, height } = host.document
    const motions = timedMotions(layer)
    this.tracks = createTracks(motions.filter(m => !m.channel))
    const channels = createTracks(motions.filter(m => m.channel).map(m => ({ ...m, target: m.channel! })))
    if (channels.size) this.channelClock = shallowRef(clock)
    this.context = shallowReactive<Writable<LayerContext>>({
      sample: (channel, property, index = 0, time) => {
        const tracks = channels.get(channel)?.get(property)
        if (!tracks?.length) return
        const count = tracks[0]!.motion.elements ?? 1
        if (!Number.isInteger(index) || index < 0 || index >= count) return
        // A paused previous() can change step anchors without changing layer time.
        const current = this.channelClock!.value
        if (time === undefined) return sampleTracks(tracks, current, index, count, this.context.reducedMotion)
        // Explicit poses select an exact still, including a component's reduced-motion poster.
        // Step and exit times are elapsed intervals relative to the live clock.
        if (time === current.time) return sampleTracks(tracks, current, index, count)
        const delta = time - current.time
        return sampleTracks(tracks, {
          time,
          leaving: current.leaving === null ? null : current.leaving + delta,
          steps: current.steps.length ? current.steps.map(elapsed => elapsed + delta) : current.steps,
        }, index, count)
      },
      time: clock.time, duration: this.duration(), data: run.data, step: run.steps.length,
      playing: playback.playing, reducedMotion: playback.reduced, width, height,
    })
    this.element.dataset.layer = layer.id
    this.place(layer)
    const shadow = this.element.attachShadow({ mode: 'open' })
    shadow.adoptedStyleSheets = host.styles
    this.root.className = 'stage-root'
    this.root.style.justifyItems = layer.justify ?? 'stretch'
    this.root.style.alignItems = layer.align ?? 'stretch'
    shadow.append(this.root)
    this.controls = variantControls(host.controls, variantFor(host.document.variants, layer, run.data))
    this.props = shallowReactive(resolveProps(layer.props, run.data, this.controls)) as Record<string, unknown>
    this.app = createApp({ render: () => h(host.component, this.props) })
    this.app.config.errorHandler = error => host.fail(error)
    this.app.provide(layerKey, this.context)
    this.app.provide(stageKey, host.actions)
    if (this.tracks.size > 1 || (this.tracks.size === 1 && !this.tracks.has('root'))) {
      this.observer = new MutationObserver(records => {
        if (!records.some(changesTargets)) return
        this.targets = undefined
        // Vue can insert a target after update(). A paused seek has no next frame to pose it.
        try { this.move() } catch (error) { host.fail(error) }
      })
    }
  }

  async setProps(props: NonNullable<Layer['props']>) {
    this.layer = { ...this.layer, props }
    const next = resolveProps(props, this.run.data, this.controls)
    for (const name of Object.keys(this.props)) if (!Object.hasOwn(next, name)) delete this.props[name]
    Object.assign(this.props, next)
    // A Vue patch can insert elements or change animation-name. Paused layers
    // get no next frame, so settle their CSS clock before acknowledging the edit.
    await nextTick()
    this.syncAnimations(this.clock.time, { ...this.playback, jumped: true })
  }

  /** Observe the untransformed grid. Its wrap limit is authored, never the last measured width. */
  fitContent(width: number, observer: ResizeObserver) {
    this.root.style.width = 'max-content'
    this.root.style.maxWidth = width + 'px'
    this.root.style.height = 'max-content'
    this.root.style.overflowWrap = 'anywhere'
    this.resize = observer
    observer.observe(this.root, { box: 'border-box' })
    return this.root
  }

  place(layer: Placement) {
    if (this.resize && layer.basis) this.root.style.maxWidth = (layer.basis.width ?? this.context.width) + 'px'
    Object.assign(this.element.style, {
      left: `${layer.x ?? 0}px`, top: `${layer.y ?? 0}px`,
      width: `${layer.width ?? this.context.width}px`, height: `${layer.height ?? this.context.height}px`,
      opacity: String(layer.opacity ?? 1),
      transform: `rotate(${layer.rotate ?? 0}deg) scale(${layer.scale ?? 1})`,
    })
  }

  /** Requires the element to be in the document, so that components can measure themselves. */
  mount() {
    this.app.mount(this.root)
    this.observer?.observe(this.root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-motion'] })
  }

  private duration() {
    const end = Math.min(this.layer.end ?? Infinity, sceneEnd(this.run) ?? Infinity)
    return end === Infinity ? null : end - (this.layer.start ?? 0)
  }

  update(clock: LayerClock, playback: Playback) {
    this.clock = clock
    if (this.channelClock) this.channelClock.value = clock
    this.playback = playback
    Object.assign(this.context, {
      time: clock.time, duration: this.duration(), data: this.run.data, step: this.run.steps.length,
      playing: playback.playing, reducedMotion: playback.reduced,
    })
    Object.assign(this.props, resolveProps(this.layer.props, this.run.data, this.controls))
    this.move()
    this.syncAnimations(clock.time, playback)
  }

  private motionGroups() {
    if (this.targets) return this.targets
    const groups = new Map<string, Array<HTMLElement | SVGElement>>([['root', [this.root]]])
    if (this.tracks.size > 1 || !this.tracks.has('root')) {
      for (const element of this.root.querySelectorAll<HTMLElement | SVGElement>('[data-motion]')) {
        const name = element.dataset.motion!
        const group = groups.get(name)
        if (group) group.push(element)
        else groups.set(name, [element])
      }
    }
    this.targets = groups
    return groups
  }

  private move() {
    if (!this.tracks.size) return
    const clock = this.clock
    const reduced = this.context.reducedMotion
    const groups = this.motionGroups()
    for (const [target, properties] of this.tracks) {
      const elements = groups.get(target) ?? []
      elements.forEach((element, index) => {
        const pose: Pose = new Map()
        for (const [name, tracks] of properties) pose.set(name, sampleTracks(tracks, clock, index, elements.length, reduced))
        applyPose(element, pose, index, elements.length)
      })
    }
  }

  /** The CSS animations of the component also follow pauses, jumps and the playback rate. */
  private syncAnimations(time: number, { playing, rate, jumped }: Playback) {
    const state = `${playing}:${rate}`
    // A run can wrap more than once in a tick, even when its local time appears to increase.
    const resync = jumped || this.iteration !== this.run.iteration || state !== this.settled
    if (playing && !resync) return
    this.iteration = this.run.iteration
    this.settled = state
    for (const animation of this.root.getAnimations({ subtree: true })) {
      if (!(animation instanceof CSSAnimation)) continue
      if (animation.playbackRate !== rate) animation.playbackRate = rate
      if (playing && animation.playState === 'paused') animation.play()
      if (!playing && animation.playState !== 'paused') animation.pause()
      // Set the hold time after pause() so a pending pause cannot advance one more frame.
      if (resync) animation.currentTime = time
    }
  }

  dispose() {
    this.resize?.unobserve(this.root)
    this.observer?.disconnect()
    this.app.unmount()
    this.element.remove()
  }
}

import { createApp, h, shallowReactive, type App, type Component } from 'vue'
import { layerKey, stageKey, type LayerContext, type StageActions } from '../component.ts'
import { resolveProps } from '../core/data.ts'
import { sceneEnd, type Run } from '../core/director.ts'
import { createTracks, sampleTracks, type LayerClock, type TrackMap } from '../core/motion.ts'
import type { Layer, StageBundle } from '../core/types.ts'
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
  styles: CSSStyleSheet[]
  actions: StageActions
  fail(error: unknown): void
}

type Writable<T> = { -readonly [K in keyof T]: T[K] }

/** One visible layer: a shadow root with its component and its motions. */
export class LayerView {
  readonly element = document.createElement('div')
  private root = document.createElement('div')
  private context: Writable<LayerContext>
  private tracks: TrackMap
  private app: App
  private settled = ''
  private run: Run
  private layer: Layer

  constructor(run: Run, layer: Layer, host: LayerHost, clock: LayerClock, playback: Playback) {
    this.run = run
    this.layer = layer
    const { width, height } = host.document
    this.tracks = createTracks(layer.motions ?? [])
    this.context = shallowReactive({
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
    const props = resolveProps(layer.props, run.data)
    this.app = createApp({ render: () => h(host.component, props) })
    this.app.config.errorHandler = error => host.fail(error)
    this.app.provide(layerKey, this.context)
    this.app.provide(stageKey, host.actions)
  }

  place(layer: Placement) {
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
  }

  private duration() {
    const end = Math.min(this.layer.end ?? Infinity, sceneEnd(this.run) ?? Infinity)
    return end === Infinity ? null : end - (this.layer.start ?? 0)
  }

  update(clock: LayerClock, playback: Playback) {
    Object.assign(this.context, {
      time: clock.time, duration: this.duration(), step: this.run.steps.length,
      playing: playback.playing, reducedMotion: playback.reduced,
    })
    this.move(clock, playback.reduced)
    this.syncAnimations(clock.time, playback)
  }

  private move(clock: LayerClock, reduced: boolean) {
    if (!this.tracks.size) return
    const groups = new Map<string, Array<HTMLElement | SVGElement>>([['root', [this.root]]])
    if (this.tracks.size > 1 || !this.tracks.has('root')) {
      for (const element of this.root.querySelectorAll<HTMLElement | SVGElement>('[data-motion]')) {
        const name = element.dataset.motion!
        groups.set(name, [...(groups.get(name) ?? []), element])
      }
    }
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
    if (playing && !jumped && state === this.settled) return
    this.settled = state
    for (const animation of this.root.getAnimations({ subtree: true })) {
      if (!(animation instanceof CSSAnimation)) continue
      if (animation.playbackRate !== rate) animation.playbackRate = rate
      if (jumped) animation.currentTime = time
      if (playing && animation.playState === 'paused') animation.play()
      if (!playing && animation.playState !== 'paused') animation.pause()
    }
  }

  dispose() {
    this.app.unmount()
    this.element.remove()
  }
}

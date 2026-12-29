import type { ContentSizes } from '../core/layout.ts'
import type { Json, Layer, SceneInput, StageBundle, StageState } from '../core/types.ts'
import type { StageEvent, StageEventType } from '../core/director.ts'

export type Fit = 'contain' | 'cover' | 'none'

export interface PlayerOptions {
  /** HTTPS origins allowed for audio clips. Embedded WAV/MP3 need no permission. */
  audioOrigins?: string[]
  autoplay?: boolean
  rate?: number
  /** How the canvas adapts to its container. `contain` by default. */
  fit?: Fit
  /** `auto` follows the preference of the system. */
  reducedMotion?: 'auto' | 'reduce' | 'ignore'
  /** Lets components receive the pointer. */
  interactive?: boolean
  /** Report active scene inputs and queues on subscription, on load and on changes. */
  trackSceneInputs?: boolean
}

export interface LayerFailure {
  scene: string
  layer: string
  message: string
}

export interface LayerMessage {
  scene: string
  layer: string
  name: string
  data: Json
}

export type PlayerEvents = Record<StageEventType, StageEvent> & {
  state: StageState
  previewLoop: number
  sceneInputs: SceneInput[]
  contentSizes: { scene: string; key: number; sizes: ContentSizes }
  message: LayerMessage
  error: LayerFailure
}

export type Placement = Pick<Layer, 'x' | 'y' | 'width' | 'height' | 'scale' | 'rotate' | 'opacity'> & {
  /** Unprojected geometry for a stack with content-sized members. */
  basis?: Pick<Layer, 'x' | 'y' | 'stackX' | 'stackY' | 'width' | 'height' | 'scale' | 'rotate' | 'opacity'>
}
export type PlaybackRange = { start: number; end: number }

export type PlayerMethod = 'play' | 'pause' | 'seek' | 'place' | 'setRate' | 'setPreviewRange' | 'next' | 'previous' | 'goTo' | 'show' | 'hide' | 'signal'
export interface PlayerCall {
  method: PlayerMethod
  args: unknown[]
}

export interface StagePlayer {
  readonly element: HTMLElement
  readonly state: StageState
  /** Call in a user gesture to unlock scene audio. */
  enableAudio(): Promise<void>
  /** Master gain in [0, 1], independent of the document. */
  setVolume(volume: number): void
  play(): void
  pause(): void
  seek(time: number, scene?: string): void
  /** Moves the open instances of a layer without restarting them. The next `load()` discards it. */
  place(scene: string, layer: string, placement: Placement): void
  setRate(rate: number): void
  next(): void
  previous(): void
  /** A count reveals completed steps. Scene-local trigger times restore their animation phase. */
  goTo(target: number | string, step?: number | readonly number[]): void
  show(scene: string, data?: Json): void
  /** Close the specified scene or all non-sequenced scenes. `immediate` skips their exit animations. */
  hide(scene?: string, options?: { immediate?: boolean }): void
  /** Opens the scenes waiting for this signal. An `id` that was already received is ignored. */
  signal(name: string, data?: Json, id?: string): void
  /** Replaces the document and starts it again. */
  /** Replaces the document. `then` runs before the first frame, for example to stay at the same instant. */
  load(bundle: StageBundle, then?: PlayerCall[]): Promise<void>
  on<K extends keyof PlayerEvents>(type: K, listener: (detail: PlayerEvents[K]) => void): () => void
  dispose(): void
}

export interface PlacementPlayer extends StagePlayer {
  /** First outstanding error of an active layer, including failed mounts. */
  readonly renderFailure?: Error
  /** Update the live Vue instances. A temporary preview leaves future instances untouched. */
  setProps(scene: string, layer: string, props: NonNullable<Layer['props']>, preview?: boolean): Promise<void>
  /** Replaces the geometry for current and future instances until the next `load()`. Omitted fields use their defaults. */
  setPlacement(scene: string, layer: string, placement: Placement): Promise<void>
  /** Repeat a half-open part of a finite sequence for this preview. A load clears it. */
  setPreviewRange(range: PlaybackRange | null): void
}

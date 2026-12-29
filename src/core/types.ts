export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/** Reads a value from the data that opened the scene, for example `user.name`. */
export interface Binding {
  $from: string
  default?: Json
}

export type PropValue = Json | Binding

export type MotionValue = number | string

export interface MotionStop {
  value: MotionValue
  /** Position inside the motion, from 0 to 1. Evenly distributed when omitted. */
  offset?: number
  /** Easing used to reach this stop from the previous one. */
  ease?: string
}

export interface Motion {
  /** A named track for useLayer().sample instead of a DOM transform. */
  channel?: string
  /** Display name for the timeline. */
  name?: string
  /** Number of staggered members in a component track. Defaults to one. */
  elements?: number
  /** Picker ID for each channel member, in sampling order. IDs can repeat. */
  members?: string[]
  /** Layer-local marker to add to delay. Only for start motions. */
  marker?: string
  /** `root` moves the whole layer. Any other name matches `data-motion` in the component. */
  target?: string
  /**
   * `start` counts from the moment the layer appears, `end` is aligned with its last frame,
   * and a number waits for that step of the scene.
   */
  at?: 'start' | 'end' | number
  delay?: number
  duration: number
  ease?: string
  /** Total time, in ms, distributed between the first and the last matching element. */
  spread?: number
  spreadFrom?: 'first' | 'last' | 'center'
  repeat?: number | 'infinite'
  alternate?: boolean
  properties: Record<string, Array<MotionValue | MotionStop>>
}

export type Alignment = 'start' | 'center' | 'end' | 'stretch'

/** Box in document pixels. It fills the canvas by default. */
export interface LayerLayout {
  x?: number
  y?: number
  /** Fine adjustments in a stack, before the group transform. */
  stackX?: number
  stackY?: number
  /** Size normal-flow content intrinsically, wrapping at width (or the canvas width). */
  fitContent?: boolean
  width?: number
  height?: number
  justify?: Alignment
  align?: Alignment
  scale?: number
  rotate?: number
  opacity?: number
}

export interface Layer extends LayerLayout {
  id: string
  name?: string
  component: string
  /** A reusable set of typed control defaults, optionally selected by signal data. */
  variant?: string | { $from: string; default?: string }
  hidden?: boolean
  /** Window inside the scene, in ms. */
  start?: number
  end?: number
  /** Per-canvas overrides keyed by exact pixel dimensions, e.g. "1080x1920". */
  layouts?: Record<string, LayerLayout>
  props?: Record<string, PropValue>
  markers?: Record<string, number | { after: string; offset: number }>
  motions?: Motion[]
}

export interface SignalStart {
  signal: string
  /** Only accepts signals whose data matches every path. */
  where?: Record<string, Json>
}

export interface AudioClip {
  id: string
  name?: string
  /** Embedded audio data URL or HTTPS URL allowed by the host. */
  src: string
  /** Scene window, source offset and fades, in milliseconds. */
  start?: number
  end?: number
  offset?: number
  fadeIn?: number
  fadeOut?: number
  volume?: number
  muted?: boolean
  loop?: boolean
}

export type Anchor = Exclude<Alignment, 'stretch'>

export interface GroupLayout {
  flow?: 'free' | 'row' | 'column'
  x?: number
  y?: number
  anchorX?: Anchor
  anchorY?: Anchor
  scale?: number
  rotate?: number
  align?: Anchor
  gap?: number
  padding?: number
  reverse?: boolean
}

/** A flat set of layer IDs. Flow order never changes paint order or timing. */
export interface LayerGroup extends GroupLayout {
  id: string
  layers: string[]
  layouts?: Record<string, GroupLayout>
}

export interface Scene {
  groups?: LayerGroup[]
  audio?: AudioClip[]
  id: string
  name?: string
  /** `manual` scenes open from the sequence or `player.show()`. */
  start?: 'manual' | 'load' | SignalStart
  /** Total time in ms, entrances and exits included. `null` holds until the scene is closed. */
  duration?: number | null
  /** Starts over until something closes it or the sequence moves on. */
  loop?: boolean
  /** What to do when the scene is requested again while it is open. */
  overlap?: 'replace' | 'queue' | 'stack' | 'ignore'
  /** Maximum number of waiting (`queue`) or simultaneous (`stack`) requests. */
  limit?: number
  layers: Layer[]
}

interface ControlLabel {
  label?: string
  group?: string
  /** Highlight this prop when inspecting this data-stage-object, data-motion or picker ID. */
  object?: string
}

export type PropertyControl = ControlLabel & (
  | { type: 'number'; default: number; min?: number; max?: number; step?: number; unit?: string }
  | { type: 'color'; default: string }
  | { type: 'option'; default: string; options: string[] }
  | { type: 'boolean'; default: boolean }
)

export interface ComponentSource {
  source: string
  /** Keys are Vue prop names. Only instance overrides are saved on a layer. */
  controls?: Record<string, PropertyControl>
}

export interface SignalSample {
  signal: string
  data?: Json
  button?: string
}

export interface ComponentVariant {
  id: string
  component: string
  values: Record<string, string | number | boolean>
}

export interface StageDocument {
  version: 1
  name?: string
  width: number
  height: number
  background?: string
  /** Plain CSS shared by every layer. */
  styles?: string
  /** WindRust configuration, for example `@theme { --color-brand: #f05; }`. */
  theme?: string
  components: Record<string, ComponentSource>
  variants?: ComponentVariant[]
  scenes: Scene[]
  /** Sample signals saved with the project for demos and standalone controls. */
  samples?: SignalSample[]
  /** Ordered scenes: slides, or the chapters of an animation. */
  sequence?: { scenes: string[]; loop?: boolean }
}

export interface Artifact {
  /** JavaScript function expression that receives a module resolver. */
  code: string
  css: string
  scopeId?: string
  controls?: ComponentSource['controls']
}

/** Compiled document. It is plain JSON and does not contain the sources. */
export interface StageBundle {
  version: 1
  document: Omit<StageDocument, 'components' | 'theme'>
  components: Record<string, Artifact>
  modules: Record<string, string>
}

/** Optional editor snapshot. Keep signal payloads out of the per-frame StageState. */
export interface SceneInput {
  key: number
  scene: string
  data: Json
  pending: Json[]
}

export interface ActiveScene {
  key: number
  scene: string
  time: number
}

export interface StageState {
  playing: boolean
  /** The sequence reached its last frame. */
  ended: boolean
  rate: number
  /** Time and duration of the whole sequence when it is finite; otherwise, of the current scene. */
  time: number
  duration: number | null
  /** Position in the sequence, or -1. */
  index: number
  scene: string | null
  step: number
  /** Scene-local times when each revealed step was triggered. Absent before the first step. */
  stepTimes?: readonly number[]
  steps: number
  active: ActiveScene[]
  queued: number
}

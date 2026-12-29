import { inject, onMounted, watch, type Ref, type InjectionKey } from 'vue'
import type { Json, MotionValue } from './core/types.ts'
import { objectPickers, type ObjectPicker } from './player/object-picker.ts'
export type { ObjectPicker, StageObject } from './player/object-picker.ts'

/** What a component knows about the layer that displays it. Everything is reactive. */
export interface LayerContext {
  /** Time in ms since the layer appeared. It follows pauses, jumps and the playback rate. */
  readonly time: number
  /** Live samples honor reduced motion. An explicit time in layer ms selects an exact still. */
  sample(channel: string, property: string, index?: number, time?: number): MotionValue | undefined
  /** Time the layer stays visible, or `null` when it holds. */
  readonly duration: number | null
  /** Data of the signal that opened the scene. */
  readonly data: Json
  /** Steps reached in the scene. */
  readonly step: number
  readonly playing: boolean
  readonly reducedMotion: boolean
  /** Canvas size in document pixels. */
  readonly width: number
  readonly height: number
}

/** Actions a component can request. */
export interface StageActions {
  next(): void
  previous(): void
  goTo(target: number | string): void
  signal(name: string, data?: Json): void
  /** Sends a `message` event to the application that owns the player. */
  emit(name: string, data?: Json): void
}

export const layerKey: InjectionKey<LayerContext> = Symbol.for('@remakelive/stage-engine:layer')
export const stageKey: InjectionKey<StageActions> = Symbol.for('@remakelive/stage-engine:stage')

function required<T>(key: InjectionKey<T>): T {
  const value = inject(key)
  if (!value) throw new Error('This component must be displayed by a stage')
  return value
}

export const useLayer = () => required(layerKey)
export const useStage = () => required(stageKey)

/** Runs once mounted and whenever time, step, duration or the motion preference changes. Use it to draw on a canvas or drive another animation library. */
export function onFrame(draw: (time: number, layer: LayerContext) => void) {
  const layer = useLayer()
  onMounted(() => draw(layer.time, layer))
  watch([() => layer.time, () => layer.step, () => layer.duration, () => layer.reducedMotion],
    () => draw(layer.time, layer), { flush: 'post' })
}

/** Register a renderer's optional object picker for the lifetime of a Vue canvas ref. */
export function useObjectPicker(canvas: Readonly<Ref<HTMLCanvasElement | null>>, picker: ObjectPicker) {
  watch(canvas, (surface, _, cleanup) => {
    if (!surface) return
    objectPickers.set(surface, picker)
    cleanup(() => { if (objectPickers.get(surface) === picker) objectPickers.delete(surface) })
  }, { immediate: true, flush: 'post' })
}

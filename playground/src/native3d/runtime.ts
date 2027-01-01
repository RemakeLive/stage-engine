import type { OutdoorSlot } from '../../../extensions/stage-characters/src/rig/outdoor-data.ts'
import type { ModelClip } from '../../../extensions/stage-characters/src/rig/animation-data.ts'
import type { MaterialId, ModelMaterial } from '../../../extensions/stage-characters/src/rig/material-data.ts'
import type { Model, Transform } from './model.ts'

export type Materials = {
  slots: ModelMaterial[]
  preview(id: MaterialId): HTMLImageElement | undefined
}
export interface Viewport {
  update(model: Model, time: number, id: string | undefined, options: {
    mode: 'translate' | 'rotate' | 'scale'
    space: 'world' | 'local'
    snap: boolean
    enabled: boolean
    transformable: boolean
  }): void
  modelMaterials(id: string): Materials | undefined
  modelAnimations(id: string): ModelClip[] | undefined
  flight(active: boolean): void
  flightKey(code: string, down: boolean): void
  resetView(): void
  frame(): void
  cancel(): void
  dispose(): void
}

interface Runtime {
  createViewport(canvas: HTMLCanvasElement, callbacks: {
    pick(id?: string): void
    orbit(active: boolean): void
    drag(active: boolean): void
    error(message: string): void
    commit(id: string, value: Transform): void
    caption(text: string): void
    materialsReady(): void
  }): Viewport
  validateNativeProps(value: unknown, duration: number): Model
  encodeGLB(bytes: ArrayBuffer): string
  outdoorSlots(encoded: string): OutdoorSlot[]
  presetNames: string[]
}

// The only executable module the Studio host imports is the optional,
// same-origin build artifact. JSON and catalog entries contain data only.
let active: Runtime | undefined
export async function runtime(): Promise<Runtime> {
  // Project workers live in assets/ (src/ during development).
  const base = typeof document === 'undefined' ? new URL('../', location.href) : location.href
  const url = new URL('./stage-3d/studio-viewport.js', base)
  return active ??= await import(/* @vite-ignore */ url.href) as Runtime
}

export function validator() {
  return active?.validateNativeProps
}

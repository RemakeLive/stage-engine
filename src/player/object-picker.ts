export interface StageObject {
  /** Unique within the layer. Keep it stable across frames and remounts. */
  id: string
  name?: string
  parent?: string
  /** Bounds in canvas backing pixels, measured from the top left. */
  bounds?: { x: number; y: number; width: number; height: number }
}

export interface ObjectPicker {
  /** Expose objects at the current time, without reading the display buffer. */
  objects(): readonly StageObject[]
  /** Front to back at a point in backing pixels. null means transparent. */
  pick(x: number, y: number): string | readonly string[] | null
}

export const objectPickers = new WeakMap<HTMLCanvasElement, ObjectPicker>()

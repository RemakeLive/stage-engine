import type { Binding, Json, PropValue, SignalStart } from './types.ts'

export function isBinding(value: unknown): value is Binding {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && typeof (value as Binding).$from === 'string'
}

/** Reads own properties only, so a path can never reach a prototype. */
export function readPath(data: Json | undefined, path: string): Json | undefined {
  let value = data
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return
    value = (value as Record<string, Json>)[key]
  }
  return value
}

export function resolveProps(props: Record<string, PropValue> = {}, data: Json) {
  return Object.fromEntries(Object.entries(props).map(([name, value]) => [
    name,
    isBinding(value) ? (readPath(data, value.$from) ?? value.default) : value,
  ]))
}

export function matchesSignal(start: SignalStart, name: string, data: Json) {
  return start.signal === name && Object.entries(start.where ?? {})
    .every(([path, expected]) => JSON.stringify(readPath(data, path)) === JSON.stringify(expected))
}

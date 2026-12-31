import type { Binding, ComponentSource, Json, PropertyControl, PropValue, SignalStart } from './types.ts'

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

export function acceptsControl(control: PropertyControl, value: unknown) {
  switch (control.type) {
    case 'boolean': return typeof value === 'boolean'
    case 'color': return typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)
    case 'option': return typeof value === 'string' && control.options.includes(value)
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value) ||
        value < (control.min ?? -Infinity) || value > (control.max ?? Infinity)) return false
      if (!control.step) return true
      const ticks = (value - (control.min ?? 0)) / control.step
      return Math.abs(ticks - Math.round(ticks)) < 1e-7
    }
  }
}

/** Editing a linked control changes only its fallback. A reset must keep the signal path. */
export function controlOverride(previous: PropValue | undefined, value: Json) {
  if (!isBinding(previous)) return value
  return value === null ? { $from: previous.$from } : { ...previous, default: value }
}

export function resolveProps(props: Record<string, PropValue> = {}, data: Json, controls?: ComponentSource['controls']) {
  const result = Object.fromEntries(Object.entries(props).map(([name, value]) => [
    name,
    isBinding(value) ? (readPath(data, value.$from) ?? value.default) : value,
  ]))
  if (!controls) return result
  for (const [name, control] of Object.entries(controls)) {
    const override = Object.hasOwn(props, name) ? props[name] : undefined
    const resolved = result[name]
    if (!acceptsControl(control, resolved)) {
      result[name] = isBinding(override) && acceptsControl(control, override.default) ? override.default : control.default
    }
  }
  return result
}

/** Structural equality that ignores object key order. */
export function sameJson(left: Json | undefined, right: Json | undefined): boolean {
  if (left === right) return true
  if (typeof left !== typeof right || left === null || right === null) return left === right
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right)
      && left.length === right.length
      && left.every((item, index) => sameJson(item, right[index]))
  }
  if (typeof left === 'object' && typeof right === 'object') {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    for (const key of keys) {
      if (!Object.hasOwn(left, key) || !Object.hasOwn(right, key)) return false
      if (!sameJson((left as Record<string, Json>)[key], (right as Record<string, Json>)[key])) return false
    }
    return true
  }
  return false
}

export function matchesSignal(start: SignalStart, name: string, data: Json) {
  return start.signal === name && Object.entries(start.where ?? {})
    .every(([path, expected]) => sameJson(readPath(data, path), expected as Json))
}

/** Keep a bounded deduplication window across successive deliveries. */
export function acceptSignalId(seen: Set<string>, id?: string) {
  if (id === undefined) return true
  if (seen.has(id)) return false
  seen.add(id)
  if (seen.size > 512) seen.delete(seen.values().next().value!)
  return true
}

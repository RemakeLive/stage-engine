import type { Json, Layer } from '../core/types.ts'

type Props = NonNullable<Layer['props']>
// Keep paths structured. A property name is always a literal own key.
export type Change = { set: Json } | { fields: [string, Change | null][]; length?: number; from?: [number, number][] }

function diff(before: Json | undefined, after: Json): Change | undefined {
  if (before === after) return
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object' ||
    Array.isArray(before) !== Array.isArray(after)) return { set: after }
  const fields: [string, Change | null][] = []
  const from: [number, number][] = []
  const indices = Array.isArray(before) && Array.isArray(after) && before.length !== after.length
    ? new Map(before.map((value, index) => [value, index])) : undefined
  const old = before as Record<string, Json>
  for (const [key, value] of Object.entries(after)) {
    // Inserts and removals can shift a long suffix of shared model objects.
    const original = indices?.get(value)
    if (original !== undefined && original !== Number(key)) {
      from.push([Number(key), original])
      continue
    }
    const change = diff(Object.hasOwn(old, key) ? old[key] : undefined, value)
    if (change) fields.push([key, change])
  }
  if (Array.isArray(after)) {
    if (before.length !== after.length) return { fields, length: after.length, from }
  } else {
    for (const key of Object.keys(before)) if (!Object.hasOwn(after, key)) fields.push([key, null])
  }
  if (fields.length) return { fields }
}

export function propsPatch(before: Props, after: Props): Change {
  return diff(before as Json, after as Json) ?? { fields: [] }
}

function apply(before: Json | undefined, change: Change): Json {
  if ('set' in change) return change.set
  if (!before || typeof before !== 'object') throw Error('Stale props patch')
  const next = Array.isArray(before) ? before.slice() : { ...before }
  if (change.length !== undefined && Array.isArray(next) && Array.isArray(before)) {
    next.length = change.length
    for (const [to, source] of change.from ?? []) next[to] = before[source]!
  }
  for (const [key, edit] of change.fields) {
    if (edit === null) Reflect.deleteProperty(next, key)
    else Object.defineProperty(next, key, {
      value: apply(Object.hasOwn(before, key) ? Reflect.get(before, key) : undefined, edit),
      writable: true, enumerable: true, configurable: true,
    })
  }
  return next
}

export function applyPropsPatch(before: Props, change: Change): Props {
  return apply(before as Json, change) as Props
}

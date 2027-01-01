import type { Json, Layer } from '../core/types.ts'

type Props = NonNullable<Layer['props']>
// Keep paths structured. A property name is always a literal own key.
export type Change = { set: Json } | { fields: [string, Change | null][]; length?: number; from?: [number, number][] }

function itemId(value: Json) {
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.id === 'string') return value.id
}

function diff(before: Json | undefined, after: Json): Change | undefined {
  if (before === after) return
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object' ||
    Array.isArray(before) !== Array.isArray(after)) return { set: after }
  const fields: [string, Change | null][] = []
  const from: [number, number][] = []
  // The compiled player snapshot and the editor can have distinct object
  // identities. An ID only proposes a base. Always diff its contents too.
  const indices = new Map<string, number>()
  if (Array.isArray(before)) before.forEach((value, i) => {
    const id = itemId(value)
    if (id !== undefined) indices.set(id, i)
  })
  const old = before as Record<string, Json>
  for (const [key, value] of Object.entries(after)) {
    const id = indices.size ? itemId(value) : undefined
    const original = id === undefined ? undefined : indices.get(id)
    if (original !== undefined && original !== Number(key)) from.push([Number(key), original])
    const source = original === undefined ? key : String(original)
    const change = diff(Object.hasOwn(old, source) ? old[source] : undefined, value)
    if (change) fields.push([key, change])
  }
  if (Array.isArray(after)) {
    if (from.length || before.length !== after.length) return { fields, length: after.length, from }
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
      value: apply(Object.hasOwn(next, key) ? Reflect.get(next, key) : undefined, edit),
      writable: true, enumerable: true, configurable: true,
    })
  }
  return next
}

export function applyPropsPatch(before: Props, change: Change): Props {
  return apply(before as Json, change) as Props
}

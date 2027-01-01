import { sameJson, type Json, type StageDocument } from '../../src/index.ts'

export interface Draft { base: string; text: string }

type Row = Record<string, Json>
const record = (value: Json | undefined): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value)

function byId(rows: Json[]) {
  const index = new Map<string, Row>()
  for (const row of rows) {
    if (!record(row) || typeof row.id !== 'string' || index.has(row.id)) return
    index.set(row.id, row)
  }
  return index
}

/** Rebase the user's field edits onto the latest document. A conflicting draft wins only after confirmation. */
export function mergeDraft(base: Json, draft: Json, current: Json) {
  const conflicts: string[] = []
  function merge(before: Json | undefined, local: Json | undefined, latest: Json | undefined, path: string): Json | undefined {
    if (sameJson(before, local)) return latest
    if (sameJson(before, latest) || sameJson(local, latest)) return local
    // Two first overrides can independently create the same layer.props object.
    if ((before === undefined || record(before)) && record(local) && record(latest)) {
      const result: Row = Object.create(null)
      for (const key of new Set([...Object.keys(latest), ...Object.keys(local)])) {
        const own = (row?: Row) => row && Object.hasOwn(row, key) ? row[key] : undefined
        const value = merge(own(before), own(local), own(latest), path ? path + '.' + key : key)
        if (value !== undefined) result[key] = value
      }
      return result
    }
    if (Array.isArray(before) && Array.isArray(local) && Array.isArray(latest)) {
      const original = byId(before), mine = byId(local), theirs = byId(latest)
      if (original && mine && theirs) {
        const ids = [...original.keys()], localIds = [...mine.keys()], currentIds = [...theirs.keys()]
        // Accept one structural edit only when the other side edits fields
        // on retained rows. A rename or deletion of an edited ID is ambiguous.
        const fieldsOnly = (rows: Map<string, Row>, other: Map<string, Row>) =>
          sameJson(ids, [...rows.keys()]) && ids.every(id => other.has(id) || sameJson(original.get(id), rows.get(id)))
        let order = localIds
        if (!sameJson(localIds, currentIds)) {
          if (fieldsOnly(mine, theirs)) order = currentIds
          else if (!fieldsOnly(theirs, mine)) conflicts.push(path || 'document.json')
        }
        // Confirming conflicting membership chooses the draft's structure.
        // Retained rows still need their independent field changes.
        return order.map((id, i) => {
          const left = mine.get(id), right = theirs.get(id)
          if (!left || !right) return left ?? right!
          const field = path + '[' + i + ']'
          if (!original.has(id) && !sameJson(left, right)) {
            // Two distinct new rows cannot safely share an identity.
            conflicts.push(field)
            return left
          }
          return merge(original.get(id), left, right, field)!
        })
      }
    }
    conflicts.push(path || 'document.json')
    return local
  }
  return { document: merge(base, draft, current, '')!, conflicts }
}

// Split only simple SFCs whose top-level boundaries we can identify without a
// compiler. Nested templates, repeated blocks and custom sections stay opaque.
function blocks(source: string) {
  const tags = [...source.matchAll(/<(\/?)(script|template|style)(?:\s[^<>]*)?>/g)]
  if (!tags.length || tags.length % 2) return
  const parts: { name: string; prefix: string; body: string }[] = []
  let offset = 0
  for (let i = 0; i < tags.length; i += 2) {
    const start = tags[i]!, end = tags[i + 1]!
    const name = start[2]!
    if (start[1] || end[0] !== '</' + name + '>' || parts.some(part => part.name === name)) return
    if (source.slice(offset, start.index).trim() || start[0].endsWith('/>')) return
    const body = start.index + start[0].length
    parts.push({ name, prefix: source.slice(offset, body), body: source.slice(body, end.index) })
    offset = end.index + end[0].length
  }
  const tail = source.slice(offset)
  if (!tail.trim()) return { parts, tail }
}

/** Keep concurrent CLI edits to other Vue blocks, even if the user overrides one block. */
export function mergeComponentDraft({ base, text }: Draft, current: string) {
  const before = blocks(base), local = blocks(text), latest = blocks(current)
  if (!before || !local || !latest) return
  const aligned = (file: typeof before) => file.tail === before.tail && file.parts.length === before.parts.length &&
    file.parts.every((part, i) => part.prefix === before.parts[i]!.prefix)
  if (!aligned(local) || !aligned(latest)) return
  const conflicts: string[] = []
  const source = before.parts.map(({ name, prefix, body }, i) => {
    const mine = local.parts[i]!.body, theirs = latest.parts[i]!.body
    if (mine !== body && theirs !== body && mine !== theirs) conflicts.push(name)
    return prefix + (mine === body ? theirs : mine) + '</' + name + '>'
  }).join('') + before.tail
  return { source, conflicts }
}

const storage = 'stage-engine:pending-drafts'

/** Reload recovery is tab-local. Never add unapplied code to project files or exports. */
export function saveDrafts(project: StageDocument, file: string, drafts: Map<string, Draft>, example: string) {
  try {
    // Exact identity prevents attaching a stale draft to an unrelated project with the same IDs.
    if (drafts.size) sessionStorage.setItem(storage, JSON.stringify({ project, file, example, drafts: [...drafts] }))
    else sessionStorage.removeItem(storage)
  } catch { /* Storage can be disabled or full. The applied project has its own autosave. */ }
}

// An unapplied edit belongs to the exact downloaded revision, which may no
// longer be available. Restore it through the normal document validation path.
export function pendingExample(name: string): StageDocument | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) ?? 'null')
    if (name && saved?.example === name && Array.isArray(saved.drafts) && saved.drafts.length) return saved.project
  } catch { /* A missing snapshot doesn't prevent an ordinary catalog load. */ }
}

export function recoverDrafts(project: StageDocument, drafts: Map<string, Draft>) {
  try {
    const saved = sessionStorage.getItem(storage)
    if (!saved) return
    sessionStorage.removeItem(storage)
    const snapshot = JSON.parse(saved)
    if (JSON.stringify(snapshot.project) !== JSON.stringify(project) || !Array.isArray(snapshot.drafts)) return
    const files = [...Object.keys(project.components), 'document.json']
    for (const pair of snapshot.drafts) {
      if (!Array.isArray(pair) || !files.includes(pair[0])) continue
      const [name, item] = pair
      if (typeof item?.base === 'string' && typeof item?.text === 'string') drafts.set(name, { base: item.base, text: item.text })
    }
    if (drafts.size) return drafts.has(snapshot.file) ? snapshot.file as string : drafts.keys().next().value
  } catch { /* A corrupt or unavailable session must not prevent project loading. */ }
}

import { sameJson, type Json, type StageDocument } from '../../src/index.ts'

export interface Draft { base: string; text: string }

type Row = Record<string, Json>
const record = (value: Json | undefined): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value)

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
      // Scenes and layers have stable IDs. Reorders, deletions and anonymous arrays
      // need a decision instead of guessing which element the user meant.
      const aligned = (rows: Json[]) => rows.length === before.length && rows.every((item, i) => {
        const original = before[i]
        return record(item) && record(original) && typeof original.id === 'string' && original.id === item.id
      })
      if (aligned(local) && aligned(latest)) {
        return before.map((item, i) => merge(item, local[i], latest[i], path + '[' + i + ']')!)
      }
    }
    conflicts.push(path || 'document.json')
    return local
  }
  return { document: merge(base, draft, current, '')!, conflicts }
}

const storage = 'stage-engine:pending-drafts'

/** Reload recovery is tab-local. Never add unapplied code to project files or exports. */
export function saveDrafts(project: StageDocument, file: string, drafts: Map<string, Draft>) {
  try {
    // Exact identity prevents attaching a stale draft to an unrelated project with the same IDs.
    sessionStorage.removeItem(storage)
    if (drafts.size) sessionStorage.setItem(storage, JSON.stringify({ project, file, drafts: [...drafts] }))
  } catch { /* Storage can be disabled or full. The applied project has its own autosave. */ }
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

// localStorage remains the cross-tab revision pointer. Each large snapshot
// gets a unique IndexedDB key. Never publish the pointer before its data.
const table = 'snapshots'
const prefix = 'stage:idb:'
const journal = 'stage-engine:pending-snapshot'
let database: IDBDatabase | undefined
let opening: Promise<IDBDatabase> | undefined

export function prepareStorage() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('stage-engine:projects', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(table)
    request.onsuccess = () => {
      database = request.result
      database.onversionchange = () => {
        database?.close()
        database = opening = undefined
      }
      resolve(database)
    }
    request.onerror = () => { opening = undefined; reject(request.error) }
  })
}

async function transaction<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore) => IDBRequest<T>) {
  // Begin synchronously on pagehide. A new tab's read transaction is then
  // queued behind the write even if the old tab cannot process oncomplete.
  const db = database ?? await prepareStorage()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(table, mode)
    tx.onabort = () => reject(tx.error)
    const request = start(tx.objectStore(table))
    tx.oncomplete = () => resolve(request.result)
    // On pagehide Chromium can tear down the page before dispatching the
    // request's success event. Request commit while the page is still alive.
    if (mode === 'readwrite') tx.commit?.()
  })
}

export async function writeLarge(json: string, previous?: string | null) {
  const key = prefix + crypto.randomUUID()
  const writing = transaction('readwrite', store => store.add(json, key))
  // Keep the previous revision for the same conflict check as a normal save.
  // If the old inline snapshot does not fit, prefer a tab-local recovery.
  try { sessionStorage.setItem(journal, JSON.stringify({ key, previous })) } catch {
    try { sessionStorage.setItem(journal, key) } catch { /* Session storage is blocked. */ }
  }
  await writing
  return key
}

export function committed() {
  try { sessionStorage.removeItem(journal) } catch { /* No session storage. */ }
}

export async function readSnapshot(value: string) {
  if (!value.startsWith(prefix)) return value
  const json = await transaction('readonly', store => store.get(value))
  if (typeof json !== 'string') throw Error('Missing project snapshot')
  return json
}

// A page can unload after its transaction commits but before oncomplete
// updates the pointer. Never replace a newer revision saved by another tab.
export async function recoverWrite(storage: string) {
  try {
    const pending = sessionStorage.getItem(journal)
    if (!pending) return
    const { key, previous } = pending.startsWith(prefix) ? { key: pending } : JSON.parse(pending)
    if (typeof key === 'string' && key.startsWith(prefix)) {
      const json = await readSnapshot(key)
      const shared = localStorage.getItem(storage)
      const tab = sessionStorage.getItem(storage)
      if (tab === null && (previous === shared || key === shared)) {
        localStorage.setItem(storage, key)
        if (shared !== key) discardSnapshot(shared)
      } else {
        sessionStorage.setItem(storage, key)
        if (tab !== key && tab !== shared) discardSnapshot(tab)
      }
      committed()
      return json
    }
  } catch { committed() }
}

export function discardSnapshot(value: string | null) {
  if (value?.startsWith(prefix)) void transaction('readwrite', store => store.delete(value)).catch(() => {})
}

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
  })
}

export async function writeLarge(json: string) {
  const key = prefix + crypto.randomUUID()
  const writing = transaction('readwrite', store => store.add(json, key))
  try { sessionStorage.setItem(journal, key) } catch { /* Commit still works when session storage is blocked. */ }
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

// Recover a write that committed while the old page was unloading. Keep it
// tab-local until a deliberate save to avoid overwriting a concurrent tab.
export async function recoverWrite() {
  try {
    const key = sessionStorage.getItem(journal)
    if (key?.startsWith(prefix)) {
      const json = await readSnapshot(key)
      sessionStorage.setItem('stage-engine:document', key)
      committed()
      return json
    }
  } catch { committed() }
}

export function discardSnapshot(value: string | null) {
  if (value?.startsWith(prefix)) void transaction('readwrite', store => store.delete(value)).catch(() => {})
}

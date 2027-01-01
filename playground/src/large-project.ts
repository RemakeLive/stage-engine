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

export const inlineLimit = 4 * 1024 * 1024

// LAN previews can lack randomUUID even for small, inline-only projects.
function snapshotKey() {
  return prefix + (crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'))
}

// A worker can commit just before navigation without delivering its reply.
// Give unclaimed keys the same bounded lifetime as abandoned tab copies.
export function reserveSnapshot() {
  const key = snapshotKey()
  try { localStorage.setItem(marker + key, String(Date.now() + away)) } catch { /* Best effort cleanup. */ }
  return key
}

export function releaseSnapshot(key: string) {
  try { localStorage.removeItem(marker + key) } catch { /* Lease expires automatically. */ }
}

export async function persistSnapshot(key: string, json: string) {
  await transaction('readwrite', store => store.add(json, key))
  return key
}

export async function writeLarge(json: string, previous?: string | null) {
  const key = snapshotKey()
  const writing = persistSnapshot(key, json)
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
        // The old tab pointer can still belong to a duplicated window.
        sessionStorage.setItem(storage, key)
      }
      committed()
      return json
    }
  } catch { committed() }
}

export function discardSnapshot(value: string | null) {
  if (!value?.startsWith(prefix)) return
  try { if (localStorage.getItem(marker + value)) return } catch { return }
  void transaction('readwrite', store => store.delete(value)).catch(() => {})
}

// A popup inherits sessionStorage by value. Neither window owns its
// snapshot exclusively. A shared lock pins it for the document's lifetime.
// Also allow a new window to initialize, and preserve Back/reload recovery
// when the document is no longer alive to hold a lock.
const marker = 'stage-engine:tab-snapshot:'
const grace = 10_000
const away = 86_400_000
let release: (() => void) | undefined
let cleanup: ReturnType<typeof setTimeout> | undefined

export function trackTab(storage: string, key: string | null) {
  release?.()
  release = undefined
  if (key?.startsWith(prefix)) {
    const protect = (ms: number) => {
      try {
        const until = Math.max(Number(localStorage.getItem(marker + key)), Date.now() + ms)
        localStorage.setItem(marker + key, String(until))
      } catch { /* Storage disabled or full. */ }
    }
    const leaving = () => protect(away)
    addEventListener('pagehide', leaving)
    if (navigator.locks) {
      const held = new Promise<void>(resolve => {
        release = () => {
          // A freshly duplicated window may have inherited this pointer but
          // not yet reached Studio startup to acquire its own shared lock.
          protect(grace)
          removeEventListener('pagehide', leaving)
          resolve()
        }
      })
      void navigator.locks.request(key, { mode: 'shared' }, () => held).catch(leaving)
      protect(grace)
    } else {
      // Browsers without Web Locks use a renewable lease.
      leaving()
      const heartbeat = setInterval(leaving, 60_000)
      release = () => { removeEventListener('pagehide', leaving); clearInterval(heartbeat) }
    }
  }
  collectTabs(storage)
}

function collectTabs(storage: string) {
  clearTimeout(cleanup)
  try {
    let next = Infinity
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(marker + prefix)) continue
      const until = Number(localStorage.getItem(name))
      if (until > Date.now()) {
        next = Math.min(next, until)
        continue
      }
      const key = name.slice(marker.length)
      const collect = async () => {
        if (Number(localStorage.getItem(name)) > Date.now() || key === localStorage.getItem(storage)) return
        await transaction('readwrite', store => store.delete(key))
        localStorage.removeItem(name)
      }
      if (navigator.locks) {
        void navigator.locks.request(key, { ifAvailable: true }, lock => lock && collect()).catch(() => {})
      } else void collect().catch(() => {})
    }
    if (Number.isFinite(next)) cleanup = setTimeout(() => collectTabs(storage), Math.max(1000, next - Date.now()))
  } catch { /* Storage disabled. Keep the recovery data. */ }
}

// IndexedDB is shared by the optional editor and studio on the same origin.
// Transactions resolve only after commit; failed writes never replace the last copy.
const database = 'stage-3d-projects-v1'
export const MAX_PROJECT_BYTES = 64 * 1024 * 1024
export const MAX_SCENE_OBJECTS = 2048
function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('documents')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Project storage is blocked'))
  })
}
async function operation<T>(mode: IDBTransactionMode, apply: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await connect()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('documents', mode)
      const request = apply(tx.objectStore('documents'))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Project storage failed'))
    })
  } finally { db.close() }
}
export function writeProject(key: string, snapshot: string) {
  if (new Blob([snapshot]).size > MAX_PROJECT_BYTES) throw new Error('Stage project exceeds 64 MiB')
  return operation('readwrite', store => store.put(snapshot, key))
}
export function readProject(key: string): Promise<string | undefined> {
  return operation('readonly', store => store.get(key))
}
export function removeProject(key: string) {
  return operation('readwrite', store => store.delete(key))
}
const pointer = 'stage-3d:handoff-token'
const legacy = 'stage-3d:handoff'
export async function writeHandoff(snapshot: string) {
  const previous = sessionStorage.getItem(pointer)
  const token = 'handoff:' + crypto.randomUUID()
  await writeProject(token, snapshot)
  try { sessionStorage.setItem(pointer, token) }
  catch (error) { await removeProject(token); throw error }
  if (previous) void removeProject(previous).catch(() => {})
}
export async function readHandoff() {
  const token = sessionStorage.getItem(pointer)
  const snapshot = token ? await readProject(token) : sessionStorage.getItem(legacy)
  return snapshot ? { snapshot, async consume() {
    if (token) { await removeProject(token); sessionStorage.removeItem(pointer) }
    else sessionStorage.removeItem(legacy)
  } } : undefined
}

import { processProject, type Prepared, type ProjectJob } from './project-io.ts'
import { indexAssets, packSnapshot } from './snapshot-assets.ts'

// Reuse an idle validation worker only for snapshots. Concurrent writes
// always own separate workers. A new open supersedes the old asset table.
type Idle = { worker: Worker; index: ReturnType<typeof indexAssets>['index'] }
let idle: Idle | undefined
let generation = 0
let expiry: ReturnType<typeof setTimeout> | undefined
function release() {
  clearTimeout(expiry)
  idle?.worker.terminate()
  idle = undefined
}

export function projectTask(job: ProjectJob & { kind: 'native' }, signal: AbortSignal): Promise<Prepared>
export function projectTask(job: ProjectJob & { kind: 'snapshot' }): Promise<string>
export function projectTask(job: ProjectJob & { kind: 'html' | 'json' }): Promise<Blob>
export function projectTask(job: ProjectJob & { kind: 'parse' }, signal?: AbortSignal): Promise<unknown>
export async function projectTask(job: ProjectJob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (job.kind === 'native') {
    generation++
    release()
  }
  const current = generation
  const cached = job.kind === 'snapshot' ? idle : undefined
  if (cached) {
    clearTimeout(expiry)
    idle = undefined
  }
  // Opaque embedded editors and older deployments may lack a worker script.
  let worker: Worker
  try {
    worker = cached?.worker ?? new Worker(new URL('./project-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return processProject(job)
  }
  let reuse: Idle | undefined
  let cancel: (() => void) | undefined
  try {
    return await new Promise<unknown>((resolve, reject) => {
      cancel = () => reject(signal?.reason)
      signal?.addEventListener('abort', cancel, { once: true })
      const packed = cached && job.kind === 'snapshot' ? packSnapshot(job.project, cached.index) : undefined
      worker.onmessage = ({ data }) => {
        if (data.error !== undefined) return reject(Error(data.error))
        if (job.kind === 'native' && data.assets) {
          const { index, slots } = indexAssets(data.result.document)
          if (slots.length === data.assets) reuse = { worker, index }
        } else if (packed?.references.size) reuse = cached
        resolve(data.result)
      }
      worker.onmessageerror = () => reject(Error('Invalid project worker reply'))
      worker.onerror = event => {
        event.preventDefault()
        resolve(processProject(job))
      }
      worker.postMessage(packed ? { ...job, ...packed } : job)
    })
  } finally {
    if (cancel) signal?.removeEventListener('abort', cancel)
    if (reuse && current === generation && !idle) {
      worker.onmessage = worker.onmessageerror = worker.onerror = null
      idle = reuse
      expiry = setTimeout(release, 60_000)
    } else worker.terminate()
  }
}

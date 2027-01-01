import { processProject, type Prepared, type ProjectJob } from './project-io.ts'

export function projectTask(job: ProjectJob & { kind: 'native' }, signal: AbortSignal): Promise<Prepared>
export function projectTask(job: ProjectJob & { kind: 'snapshot' }): Promise<string>
export function projectTask(job: ProjectJob & { kind: 'html' | 'json' }): Promise<Blob>
export function projectTask(job: ProjectJob & { kind: 'parse' }, signal?: AbortSignal): Promise<unknown>
export async function projectTask(job: ProjectJob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  // Opaque embedded editors and older deployments may lack a worker script.
  let worker: Worker
  try {
    worker = new Worker(new URL('./project-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return processProject(job)
  }
  let cancel: (() => void) | undefined
  try {
    return await new Promise<unknown>((resolve, reject) => {
      cancel = () => reject(signal?.reason)
      signal?.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }) => data.error === undefined ? resolve(data.result) : reject(Error(data.error))
      worker.onmessageerror = () => reject(Error('Invalid project worker reply'))
      worker.onerror = event => {
        event.preventDefault()
        resolve(processProject(job))
      }
      worker.postMessage(job)
    })
  } finally {
    if (cancel) signal?.removeEventListener('abort', cancel)
    worker.terminate()
  }
}

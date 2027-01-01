import type { StageBundle } from '../core/types.ts'
import type { StageCompiler } from './index.ts'

export interface WorkerCompiler extends StageCompiler {
  dispose(): void
}

export interface CompilerReply {
  id: number
  bundle?: StageBundle
  error?: { name: string; message: string; component?: string; path?: string }
}

/** Compiles in a worker created from `@remakelive/stage-engine/compiler/worker`. */
export function createWorkerCompiler(worker: Worker): WorkerCompiler {
  return workerClient(worker, false)
}

// Studio owns a validated, plain document. SDK callers may pass reactive
// proxies or rely on JSON normalization, so keep the direct path internal.
export function createStudioCompiler(worker: Worker): WorkerCompiler {
  return workerClient(worker, true)
}

function workerClient(worker: Worker, plain: boolean): WorkerCompiler {
  const pending = new Map<number, { resolve: (bundle: StageBundle) => void; reject: (error: Error) => void }>()
  let last = 0
  let fatal: Error | undefined
  const rejectAll = (message: string) => {
    // A worker can fail before the first compile call reaches it.
    fatal ??= new Error(message)
    for (const { reject } of pending.values()) reject(fatal)
    pending.clear()
  }
  worker.addEventListener('message', ({ data }: MessageEvent<CompilerReply>) => {
    const request = pending.get(data.id)
    pending.delete(data.id)
    if (data.bundle) request?.resolve(data.bundle)
    else request?.reject(Object.assign(new Error(data.error?.message), data.error))
  })
  worker.addEventListener('error', event => rejectAll(event.message || 'The compiler worker failed to load'))
  return {
    compile(document, options) {
      if (fatal) return Promise.reject(fatal)
      return new Promise((resolve, reject) => {
        const id = ++last
        pending.set(id, { resolve, reject })
        const request = { id, document, options }
        try {
          worker.postMessage(plain ? request : JSON.parse(JSON.stringify(request)))
        } catch (failure) {
          pending.delete(id)
          reject(failure)
        }
      })
    },
    dispose() {
      worker.terminate()
      rejectAll('The compiler was closed')
    },
  }
}

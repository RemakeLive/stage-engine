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
  const pending = new Map<number, { resolve: (bundle: StageBundle) => void; reject: (error: Error) => void }>()
  let last = 0
  const rejectAll = (message: string) => {
    for (const { reject } of pending.values()) reject(new Error(message))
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
      return new Promise((resolve, reject) => {
        const id = ++last
        pending.set(id, { resolve, reject })
        // A JSON copy also accepts reactive proxies, which cannot be cloned.
        worker.postMessage(JSON.parse(JSON.stringify({ id, document, options })))
      })
    },
    dispose() {
      worker.terminate()
      rejectAll('The compiler was closed')
    },
  }
}

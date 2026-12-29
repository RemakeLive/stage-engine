import type { LayerFailure, PlayerEvents } from './types.ts'

export class Events {
  private listeners = new Map<string, Set<(detail: never) => void>>()
  /** Errors during the initial mount happen before the caller can subscribe. */
  private initialErrors: LayerFailure[] | undefined = []
  // Mount precedes subscription both inside the isolated frame and on its host.
  // Only players tracking scene inputs publish a snapshot, including an empty one.
  private sceneInputs?: PlayerEvents['sceneInputs']

  on<K extends keyof PlayerEvents>(type: K, listener: (detail: PlayerEvents[K]) => void) {
    const group = this.listeners.get(type) ?? new Set()
    this.listeners.set(type, group.add(listener))
    if (type === 'sceneInputs' && this.sceneInputs !== undefined) listener(this.sceneInputs as PlayerEvents[K])
    if (type === 'error' && this.initialErrors) {
      const pending = this.initialErrors
      this.initialErrors = undefined
      for (const error of pending) (listener as (detail: LayerFailure) => void)(error)
    }
    return () => void group.delete(listener)
  }

  emit<K extends keyof PlayerEvents>(type: K, detail: PlayerEvents[K]) {
    if (type === 'sceneInputs') this.sceneInputs = detail as PlayerEvents['sceneInputs']
    if (type === 'error' && this.initialErrors) {
      this.initialErrors.push(detail as LayerFailure)
      if (this.initialErrors.length > 20) this.initialErrors.shift()
      return
    }
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(detail as never)
  }
}

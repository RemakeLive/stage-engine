import type { PlayerEvents } from './types.ts'

export class Events {
  private listeners = new Map<string, Set<(detail: never) => void>>()

  on<K extends keyof PlayerEvents>(type: K, listener: (detail: PlayerEvents[K]) => void) {
    const group = this.listeners.get(type) ?? new Set()
    this.listeners.set(type, group.add(listener))
    return () => void group.delete(listener)
  }

  emit<K extends keyof PlayerEvents>(type: K, detail: PlayerEvents[K]) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(detail as never)
  }
}

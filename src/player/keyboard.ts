import type { StagePlayer } from './types.ts'

/** Presentation keys: arrows, Page Up/Down, space, Enter and Home. Returns a function that removes them. */
export function bindKeyboard(player: StagePlayer, target: HTMLElement | Window = window) {
  const actions: Record<string, () => void> = {
    ArrowRight: player.next, PageDown: player.next, ' ': player.next, Enter: player.next,
    ArrowLeft: player.previous, PageUp: player.previous, Home: () => player.goTo(0),
  }
  const press = (event: Event) => {
    const { key, altKey, ctrlKey, metaKey } = event as KeyboardEvent
    const element = event.target
    if (altKey || ctrlKey || metaKey || !Object.hasOwn(actions, key)) return
    if (element instanceof HTMLElement && element.closest('input, textarea, select, button, a, [contenteditable]')) return
    event.preventDefault()
    actions[key]!()
  }
  target.addEventListener('keydown', press)
  return () => target.removeEventListener('keydown', press)
}

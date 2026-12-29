import type { StagePlayer } from './types.ts'

export function hasInteractiveKeyTarget(event: Event) {
  return event.composedPath().some(element => element instanceof Element &&
    element.matches('input, textarea, select, button, a, summary, [contenteditable]'))
}

/** Presentation keys: arrows, Page Up/Down, space, Enter and Home. Returns a function that removes them. */
export function bindKeyboard(player: StagePlayer, target: HTMLElement | Window = window) {
  const actions: Record<string, () => void> = {
    ArrowRight: player.next, PageDown: player.next, ' ': player.next, Enter: player.next,
    ArrowLeft: player.previous, PageUp: player.previous, Home: () => player.goTo(0),
  }
  const press = (event: Event) => {
    const { key, altKey, ctrlKey, metaKey } = event as KeyboardEvent
    if (event.defaultPrevented || altKey || ctrlKey || metaKey || !Object.hasOwn(actions, key)) return
    if (hasInteractiveKeyTarget(event)) return
    event.preventDefault()
    actions[key]!()
  }
  target.addEventListener('keydown', press)
  return () => target.removeEventListener('keydown', press)
}

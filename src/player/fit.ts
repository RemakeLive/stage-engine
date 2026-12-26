import type { Fit } from './types.ts'

/** Scales an element with a fixed size so that it adapts to its container. */
export function fitElement(container: HTMLElement, element: HTMLElement, mode: Fit) {
  let size = { width: 1, height: 1 }
  const update = () => {
    const { clientWidth, clientHeight } = container
    if (mode === 'none' || !clientWidth || !clientHeight) return
    const ratios = [clientWidth / size.width, clientHeight / size.height]
    const scale = mode === 'cover' ? Math.max(...ratios) : Math.min(...ratios)
    const x = (clientWidth - size.width * scale) / 2
    const y = (clientHeight - size.height * scale) / 2
    element.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
  }
  const observer = new ResizeObserver(update)
  observer.observe(container)
  return {
    resize(width: number, height: number) {
      size = { width, height }
      element.style.width = `${width}px`
      element.style.height = `${height}px`
      update()
    },
    dispose: () => observer.disconnect(),
  }
}

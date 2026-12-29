/** Wait only on explicit request. A normal seek/flush must never scan the scene. */
export function rendered(root: HTMLElement, timeout: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let frame = 0, done = false, settled = false, pending = 'document'
    const decoded = new WeakMap<HTMLImageElement, string>()
    const timer = setTimeout(() => finish(new Error('Frame still waiting for ' + pending)), timeout)
    function finish(error?: unknown) {
      done = true
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve()
    }
    function cancel() { finish(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
    // Require two consecutive animation frames. Vue may insert images, load a
    // font or mark a canvas busy while processing the previous frame.
    async function check() {
      try {
        const waiting = new Set<string>()
        const images: Promise<void>[] = []
        for (const layer of root.querySelectorAll<HTMLElement>('[data-layer]')) {
          const name = layer.closest<HTMLElement>('[data-scene]')?.dataset.scene + '/' + layer.dataset.layer
          const roots = layer.shadowRoot ? [layer.shadowRoot] : []
          for (const shadow of roots) {
            for (const el of shadow.querySelectorAll('*')) {
              if (el.shadowRoot) roots.push(el.shadowRoot)
              if (el.getAttribute('aria-busy') === 'true') waiting.add(name)
              if (!(el instanceof HTMLImageElement)) continue
              const src = el.currentSrc || el.getAttribute('src')
              if (!src || decoded.get(el) === src) continue
              pending = name + ' (image)'
              images.push(el.decode().then(() => { decoded.set(el, src) }, () => {
                if (el.isConnected && (el.currentSrc || el.getAttribute('src')) === src)
                  throw new Error(name + ': image could not be decoded')
              }))
            }
          }
        }
        if (images.length) await Promise.all(images)
        if (done) return
        if (document.fonts.status === 'loading') waiting.add('fonts')
        pending = [...waiting].join(', ') || 'paint'
        const ready = !waiting.size && !images.length
        if (ready && settled) return finish()
        settled = ready
        frame = requestAnimationFrame(check)
      } catch (error) { finish(error) }
    }
    frame = requestAnimationFrame(check)
  })
}

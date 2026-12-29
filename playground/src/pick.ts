import type { FrameRequest } from '../../src/player/frame.ts'

interface Hit { scene: string; layer: string }

/** Ask the opaque preview for the top painted layer. Each reply is bound to its own request. */
export function pick(iframe: HTMLIFrameElement, event: PointerEvent): Promise<Hit | null | undefined> {
  const rect = iframe.getBoundingClientRect()
  const x = (event.clientX - rect.x) * iframe.clientWidth / rect.width
  const y = (event.clientY - rect.y) * iframe.clientHeight / rect.height
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel()
    const finish = (hit?: Hit | null) => {
      clearTimeout(timer)
      port1.close()
      resolve(hit)
    }
    const timer = setTimeout(finish, 1000)
    port1.onmessage = ({ data }) => {
      if (data === null) finish(null)
      else if (typeof data?.scene === 'string' && typeof data.layer === 'string') finish({ scene: data.scene, layer: data.layer })
      else finish()
    }
    iframe.contentWindow?.postMessage({ kind: 'hit', x, y } satisfies FrameRequest, '*', [port2])
  })
}

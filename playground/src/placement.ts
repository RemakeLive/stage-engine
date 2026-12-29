import type { StageDocument } from '../../src/index.ts'
import type { FrameRequest } from '../../src/player/frame.ts'
import type { Placement } from '../../src/player/index.ts'

export interface LayerAddress { scene: string; layer: string }

// Keep props, Vue code, audio and animations off the pointer's message path.
// Include undefined fields too so undoing a change restores the default.
export function geometry({ x, y, width, height, rotate, scale, opacity }: Placement): Placement {
  return { x, y, width, height, rotate, scale, opacity }
}

const keys = new Set(Object.keys(geometry({})))
export function placementOnly(name: string, args: Record<string, any>): LayerAddress | undefined {
  if (name === 'update_layer' && args.index === undefined && Object.keys(args.changes).every(key => keys.has(key))) {
    return { scene: args.scene, layer: args.layer }
  }
}

/** Acknowledge actual application in the opaque iframe before accepting the next command. */
export function commitPlacement(frame: HTMLElement, document: StageDocument, address: LayerAddress) {
  const layer = document.scenes.find(row => row.id === address.scene)?.layers.find(row => row.id === address.layer)
  if (!layer || !(frame instanceof HTMLIFrameElement) || !frame.contentWindow) return false
  const target = frame.contentWindow
  const request: FrameRequest = { kind: 'placement', ...address, placement: geometry(layer) }
  return new Promise<boolean>(resolve => {
    const { port1, port2 } = new MessageChannel()
    const done = (accepted: boolean) => {
      clearTimeout(timeout)
      port1.close()
      resolve(accepted)
    }
    // A replaced or unresponsive frame takes the regular load path.
    const timeout = setTimeout(() => done(false), 2000)
    port1.onmessage = event => done(event.data === true)
    target.postMessage(request, '*', [port2])
  })
}

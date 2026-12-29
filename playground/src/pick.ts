import { computed, reactive, ref, shallowRef } from 'vue'
import type { FrameRequest } from '../../src/player/frame.ts'
import type { StageObject } from '../../src/component.ts'

export interface Hit { scene: string; layer: string; run?: number; matches?: string[] }
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 256

/** The opaque preview replies to this request alone. Never pass arbitrary frame data on to an editor command. */
function query(iframe: HTMLIFrameElement, request: FrameRequest): Promise<unknown> {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel()
    const finish = (data?: unknown) => {
      clearTimeout(timer)
      port1.close()
      resolve(data)
    }
    const timer = setTimeout(finish, 1000)
    port1.onmessage = ({ data }) => finish(data)
    iframe.contentWindow?.postMessage(request, '*', [port2])
  })
}

export async function pick(iframe: HTMLIFrameElement, event: PointerEvent): Promise<Hit | null | undefined> {
  const rect = iframe.getBoundingClientRect()
  const x = (event.clientX - rect.x) * iframe.clientWidth / rect.width
  const y = (event.clientY - rect.y) * iframe.clientHeight / rect.height
  const data = await query(iframe, { kind: 'hit', x, y }) as Hit | null | undefined
  if (data === null) return null
  if (typeof data?.scene === 'string' && typeof data.layer === 'string' && Number.isSafeInteger(data.run)) {
    const matches = Array.isArray(data.matches) ? data.matches.filter(validId) : []
    return { scene: data.scene, layer: data.layer, run: data.run, matches }
  }
}

function readObject({ id, name, parent, bounds }: StageObject): StageObject {
  const result: StageObject = { id, name: validId(name) ? name : id }
  if (validId(parent) && parent !== id) result.parent = parent
  if (bounds) {
    const { x, y, width, height } = bounds
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) result.bounds = { x, y, width, height }
  }
  return result
}

/** A transient sub-selection. One list belongs to the active instance of the selected layer. */
export function objectSelection() {
  const items = shallowRef<StageObject[]>([])
  const id = ref<string>()
  const current = computed(() => items.value.find(item => item.id === id.value))
  let request = 0
  let child: string | undefined

  function clear() {
    request++
    items.value = []
    id.value = child = undefined
  }
  async function load(iframe: HTMLIFrameElement, scene: string, layer: string, run: number) {
    const token = ++request
    const data = await query(iframe, { kind: 'objects', scene, layer, run })
    if (request !== token || !iframe.isConnected) return
    items.value = Array.isArray(data) ? data.filter(item => validId(item?.id)).map(readObject) : []
    if (!current.value) id.value = child = undefined
  }
  function choose(next?: string) {
    id.value = next
    child = undefined
  }
  function hit(ids: string[] = [], alternate = false) {
    const index = alternate && id.value ? ids.indexOf(id.value) : -1
    choose(ids[index + 1] ?? ids[0])
  }
  function up() {
    child = id.value
    id.value = current.value?.parent
  }
  function down() {
    const children = items.value.filter(item => item.parent === id.value)
    const next = children.find(item => item.id === child) ?? children[0]
    if (next) choose(next.id)
  }
  return reactive({ items, current, clear, load, choose, up, down, hit })
}

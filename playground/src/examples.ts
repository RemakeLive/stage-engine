/// <reference types="vite/client" />
import type { Json, Layer, SignalSample, StageDocument } from '../../src/index.ts'
import { sameJson } from '../../src/core/data.ts'
import { validateDocument } from '../../src/core/validate.ts'
import { projectTask } from './project-task.ts'
import { baseDirectory, extendDirectory, loadEntry, transferBytes, validId, type Directory } from './project-api.ts'

export interface Block {
  title: string
  source: string
  styles: string
  layer: Omit<Layer, 'id' | 'component'> & { x: number; y: number; width: number; height: number }
  signal?: { name: string; data: Record<string, Json> }
}
export interface ExampleSource {
  version: 1
  document: StageDocument
  credits?: { characters: { url: string; license: string } }
  samples: SignalSample[]
  start?: StageDocument
}
function check(value: unknown): asserts value {
  if (!value) throw new Error('Unsupported Stage source')
}
function documentSource(data: unknown) {
  const doc = validateDocument(data)
  // Audio is decoded by the host, outside the opaque player.
  check(doc.scenes.every((scene) => scene.audio?.every((clip) => clip.src.startsWith('data:audio/')) ?? true))
  return doc
}
export function readSource(input: unknown, expectedDuration?: number | null) {
  const data = input as ExampleSource
  check(
    data?.version === 1 &&
      Object.keys(data).every((key) => ['version', 'document', 'samples', 'start'].includes(key)),
  )
  const document = documentSource(data.document)
  if (expectedDuration !== undefined) {
    const times = document.sequence
      ? document.sequence.scenes.map((id) => document.scenes.find((scene) => scene.id === id)!.duration)
      : document.scenes.map((scene) => scene.duration)
    const duration = times.some((time) => time == null)
      ? null
      : document.sequence
        ? times.reduce<number>((sum, time) => sum + time!, 0)
        : Math.max(...(times as number[]))
    check(duration === expectedDuration)
  }
  check(Array.isArray(data.samples))
  validateDocument({ ...document, samples: data.samples })
  if (data.start !== undefined) documentSource(data.start)
  return data
}
type Progress = (received: number, total: number) => void
// Keep the metadata only for this page, not the component sources. A failed
// download invalidates the directory so Retry can pick up a new revision.
function requestDirectory() {
  const signal = AbortSignal.timeout(15000)
  const base = baseDirectory(signal)
  const complete = base.then(async index => {
    try {
      return await extendDirectory(index, signal)
    } catch (failure) {
      // Keep verified base rows usable if the optional endpoint stalls.
      if (signal.aborted) return { ...index, partial: true as const }
      throw failure
    }
  })
  const request = { base, complete, ready: undefined as Directory | undefined }
  const invalidate = () => { if (current === request) current = undefined }
  void complete.then(index => {
    request.ready = index
    if (index.partial) invalidate()
  }, invalidate)
  return request
}

let current: ReturnType<typeof requestDirectory> | undefined

// The manifest request belongs to this page. Each subscriber can leave
// independently, including the menu that closes when a row is clicked.
function subscribe<T>(promise: Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

export async function discover(signal: AbortSignal, publish?: (index: Directory) => void) {
  signal.throwIfAborted()
  const request = current ??= requestDirectory()
  if (publish && !request.ready) publish(await subscribe(request.base, signal))
  return subscribe(request.complete, signal)
}
function load(id: string, block: true, signal: AbortSignal, progress?: Progress): Promise<Block>
function load(id: string, block: false, signal: AbortSignal, progress?: Progress): Promise<ExampleSource>
async function load(id: string, block: boolean, signal: AbortSignal, progress?: Progress) {
  signal.throwIfAborted()
  const request = current ??= requestDirectory()
  const base = await subscribe(request.base, signal)
  // Existing 3D IDs can acquire outdoor settings in the supplement. Never
  // lose them because the user clicked while the manifest was in flight.
  const available = block || base.projects.some(row => row.id === id && row.editor === 'stage-2d')
  const index = request.ready ?? (available ? base : await subscribe(request.complete, signal))
  const item = block
    ? index.blocks.find((row) => row.id === id)
    : index.projects.find((row) => row.id === id || (row.editor === 'stage-3d' && row.tour?.id === id))
  if (!item) {
    if (current === request) current = undefined
    throw Error('Unknown Stage catalog item')
  }
  try {
    const { data, entry, revised } = await loadEntry(
      item, signal, (n, row) => progress?.(n, transferBytes(row)),
      (source, pending) => projectTask({ kind: 'parse', source }, pending),
    )
    signal.throwIfAborted()
    let source: ExampleSource | Block
    if ('editor' in entry && entry.editor === 'stage-3d') {
      check(import.meta.env.VITE_STAGE_3D === '1')
      const [{ acceptPrepared }, { locale }] = await Promise.all([import('./native3d/bridge.ts'), import('./i18n.ts')])
      const project = await projectTask({ kind: 'native', data, catalog: { entry, title: entry.title[locale.value === 'es' ? 'es' : 'en'] } }, signal)
      acceptPrepared(project.document)
      signal.throwIfAborted()
      source = { version: 1, ...project, samples: [] }
    } else if ('editor' in entry) source = readSource(data, entry.duration)
    else {
      source = readBlock(data)
      check(sameJson(entry.signal as Json | undefined, source.signal))
    }
    if (revised && current === request) {
      const ready = Promise.resolve(revised)
      current = revised.partial ? undefined : { base: ready, complete: ready, ready: revised }
    }
    return source
  } catch (error) {
    if (current === request && !signal.aborted) current = undefined
    throw error
  }
}
export async function loadExample(name: string, signal: AbortSignal, progress?: Progress, allow3D = true) {
  check(validId(name))
  if (!allow3D || import.meta.env.VITE_STAGE_3D !== '1') {
    const index = await subscribe((current ??= requestDirectory()).base, signal)
    check(index.projects.some(item => item.id === name && item.editor === 'stage-2d'))
  }
  return load(name, false, signal, progress)
}
export async function loadBlock(name: string, signal: AbortSignal, progress?: Progress) {
  return load(name, true, signal, progress)
}
function readBlock(input: unknown) {
  const data = input as { version: 1; block: Block }
  check(data?.version === 1 && data.block && Object.keys(data).length === 2)
  const block = data.block
  check(
    typeof block.title === 'string' && typeof block.source === 'string' && typeof block.styles === 'string',
  )
  check(
    block.layer &&
      [block.layer.x, block.layer.y, block.layer.width, block.layer.height].every(Number.isFinite),
  )
  if (block.signal !== undefined)
    check(
      typeof block.signal?.name === 'string' &&
        block.signal.name &&
        block.signal.data &&
        typeof block.signal.data === 'object' &&
        !Array.isArray(block.signal.data),
    )
  // The fully composed document is validated by editDocument before compilation.
  return block
}

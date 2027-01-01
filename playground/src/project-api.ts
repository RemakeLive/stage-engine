// Only this first-party publisher is trusted to supply reviewed component source.
// A project ID, document or query string cannot select another origin or module.
const base = 'https://remakelive.github.io/stage-assets/api/'
const root = base + 'v2/'
const MiB = 1024 * 1024
type Labels = Readonly<Record<'en' | 'es', string>>
interface FileEntry {
  readonly id: string
  readonly title: Labels
  readonly thumbnail: string
  readonly file: string
  readonly bytes: number
  readonly jsonBytes: number
  readonly encoding: 'gzip'
  readonly sha256: string
}
export interface Project extends FileEntry {
  readonly editor: 'stage-3d'
  readonly description: Labels
  readonly duration: number
}
export interface Example extends FileEntry {
  readonly editor: 'stage-2d'
  readonly description: Labels
  readonly category: Labels
  readonly duration: number | null
}
export interface BlockEntry extends FileEntry {
  readonly signal?: { name: string; data: Record<string, unknown> }
}
type Entry = Example | Project | BlockEntry
export interface Directory {
  version: 2
  projects: (Example | Project)[]
  blocks: BlockEntry[]
}

function check(value: unknown): asserts value {
  if (!value) throw new Error('Unsupported Stage project data')
}
function labels(value: unknown): value is Labels {
  return (
    !!value &&
    typeof value === 'object' &&
    ['en', 'es'].every((key) => {
      const label = Reflect.get(value, key)
      return typeof label === 'string' && label.trim().length && label.length <= 160
    })
  )
}
function size(n: number, limit: number) {
  return Number.isSafeInteger(n) && n > 0 && n <= limit
}
export function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id)
}

function validate(item: Entry, block = !('editor' in item)) {
  check(item && typeof item === 'object' && labels(item.title) && item.encoding === 'gzip')
  const prefix = block ? 'block-' : ''
  const image = 'editor' in item && item.editor === 'stage-3d' ? '.webp' : '.jpg'
  check(size(item.bytes, block ? MiB : 12 * MiB) && size(item.jsonBytes, block ? 2 * MiB : 32 * MiB))
  check(typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256))
  check(
    item.file === prefix + item.id + '-' + item.sha256 + '.bin' &&
      item.thumbnail === prefix + item.id + image,
  )
  if (block) {
    check(
      !('editor' in item) &&
        typeof item.id === 'string' &&
        /^[a-z][a-zA-Z0-9]{0,47}$/.test(item.id) &&
        !Object.hasOwn(Object.prototype, item.id),
    )
    if (item.signal !== undefined) {
      check(
        item.signal &&
          typeof item.signal.name === 'string' &&
          item.signal.name.length > 0 &&
          item.signal.name.length <= 128 &&
          item.signal.data &&
          typeof item.signal.data === 'object' &&
          !Array.isArray(item.signal.data),
      )
    }
  } else {
    check('editor' in item && validId(item.id) && labels(item.description))
    check(item.editor === 'stage-3d' || (item.editor === 'stage-2d' && labels(item.category)))
    check(
      item.duration === null
        ? item.editor === 'stage-2d'
        : size(item.duration, 3600000) && item.duration >= 16,
    )
  }
}

export function parseDirectory(input: unknown): Directory {
  const data = input as Directory
  check(data?.version === 2)
  for (const list of [data.projects, data.blocks]) {
    check(Array.isArray(list) && list.length <= 64)
    const ids = new Set<string>()
    for (const item of list) {
      validate(item, list === data.blocks)
      check(!ids.has(item.id))
      ids.add(item.id)
    }
  }
  return data
}
export function parseCatalog(input: unknown) {
  return parseDirectory(input).projects.filter((item): item is Project => item.editor === 'stage-3d')
}
export async function directory(signal: AbortSignal, revalidate = false) {
  const bytes = await download(root + 'projects.json', 65536, signal, undefined, revalidate)
  return parseDirectory(decode(bytes))
}
export async function catalog(signal: AbortSignal) {
  return parseCatalog(decode(await download(root + 'projects.json', 65536, signal)))
}
// v2 references existing immutable v1 scene files. 2D items are always v2.
function publisher(item: Entry) {
  validate(item)
  return 'editor' in item && item.editor === 'stage-3d' ? base + 'v1/' : root
}
export function thumbnail(item: Entry) {
  return publisher(item) + item.thumbnail
}
async function read(
  stream: ReadableStream<Uint8Array>,
  limit: number,
  signal: AbortSignal,
  progress?: (n: number) => void,
) {
  const result = new Uint8Array(limit)
  const reader = stream.getReader()
  let length = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      check(length + value.length <= limit)
      result.set(value, length)
      length += value.length
      progress?.(length)
    }
    signal.throwIfAborted()
    return result.subarray(0, length)
  } finally {
    void reader.cancel().catch(() => {})
  }
}
class MissingFile extends Error {}
async function download(
  file: string,
  limit: number,
  signal: AbortSignal,
  progress?: (n: number) => void,
  revalidate = false,
) {
  signal.throwIfAborted()
  const response = await fetch(file, {
    ...(revalidate && { cache: 'no-cache' as const }),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (response.status === 404) {
    void response.body?.cancel().catch(() => {})
    throw new MissingFile('Stage catalog file not found')
  }
  check(response.ok && response.body)
  return read(response.body, limit, signal, progress)
}
const decode = (data: Uint8Array) =>
  JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)) as unknown

export async function projectData(item: Entry, signal: AbortSignal, progress?: (n: number) => void) {
  const data = await download(publisher(item) + item.file, item.bytes, signal, progress)
  check(data.length === item.bytes)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  check(Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === item.sha256)
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const raw = await read(stream, item.jsonBytes, signal)
  check(raw.length === item.jsonBytes)
  return decode(raw)
}

// A Pages rollout can retire a digest while the editor is still open. Retry
// only that case, once, with the same ID and editor from a revalidated index.
export async function loadEntry(
  item: Entry,
  signal: AbortSignal,
  progress?: (received: number, entry: Entry) => void,
): Promise<{ data: unknown; entry: Entry; revised?: Directory }> {
  const read = (entry: Entry) => {
    signal.throwIfAborted()
    progress?.(0, entry)
    return projectData(entry, signal, (n) => progress?.(n, entry))
  }
  try {
    return { entry: item, data: await read(item) }
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof MissingFile)) throw error
    const revised = await directory(signal, true)
    signal.throwIfAborted()
    const entry =
      'editor' in item
        ? revised.projects.find((row) => row.id === item.id && row.editor === item.editor)
        : revised.blocks.find((row) => row.id === item.id)
    if (!entry || entry.file === item.file) throw error
    return { entry, revised, data: await read(entry) }
  }
}

// The publisher is a deployment decision. A URL, file or query string can
// select an ID, but can never select an origin or a module.
const root = 'https://remakelive.github.io/stage-assets/api/v1/'
const MiB = 1024 * 1024
type Labels = Readonly<Record<'en' | 'es', string>>
export interface Project {
  readonly id: string
  readonly editor: 'stage-3d'
  readonly title: Labels
  readonly description: Labels
  readonly duration: number
  readonly thumbnail: string
  readonly file: string
  readonly bytes: number
  readonly jsonBytes: number
  readonly encoding: 'gzip'
  readonly sha256: string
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
function validate(item: Project) {
  check(item && validId(item.id) && item.editor === 'stage-3d' && item.encoding === 'gzip')
  check(labels(item.title) && labels(item.description) && size(item.duration, 3600000) && item.duration >= 16)
  check(size(item.bytes, 12 * MiB) && size(item.jsonBytes, 32 * MiB))
  check(typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256))
  check(item.file === item.id + '-' + item.sha256 + '.bin' && item.thumbnail === item.id + '.webp')
}
export function parseCatalog(input: unknown): Project[] {
  const data = input as { version: number; projects: Project[] }
  check(data?.version === 1 && Array.isArray(data.projects) && data.projects.length <= 64)
  const ids = new Set<string>()
  for (const item of data.projects) {
    validate(item)
    check(!ids.has(item.id))
    ids.add(item.id)
  }
  return data.projects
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
async function download(file: string, limit: number, signal: AbortSignal, progress?: (n: number) => void) {
  const response = await fetch(root + file, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  check(response.ok && response.body)
  return read(response.body, limit, signal, progress)
}
const decode = (data: Uint8Array) =>
  JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)) as unknown

export async function catalog(signal: AbortSignal) {
  return parseCatalog(decode(await download('projects.json', 65536, signal)))
}
export function thumbnail(item: Project) {
  validate(item)
  return root + item.thumbnail
}
export async function projectData(item: Project, signal: AbortSignal, progress?: (n: number) => void) {
  validate(item)
  const data = await download(item.file, item.bytes, signal, progress)
  check(data.length === item.bytes)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  check(Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === item.sha256)
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const raw = await read(stream, item.jsonBytes, signal)
  check(raw.length === item.jsonBytes)
  return decode(raw)
}

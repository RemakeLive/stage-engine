// Only this first-party publisher is trusted to supply reviewed component source.
// A project ID, document or query string cannot select another origin or module.
const base = 'https://remakelive.github.io/stage-assets/api/'
const root = base + 'v2/'
const MiB = 1024 * 1024
type Labels = Readonly<Record<'en' | 'es', string>>
export type ProjectTag = Labels & { readonly id: string }
interface ProjectMetadata {
  readonly tags?: readonly ProjectTag[]
  readonly dimensions?: { readonly width: number; readonly height: number }
}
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
export interface Project extends FileEntry, ProjectMetadata {
  readonly editor: 'stage-3d'
  readonly format?: 'models-v2' | 'sequence-v1'
  readonly credits?: unknown
  readonly tour?: { id: string; name: string }
  readonly assetBytes?: number
  readonly audio?: Reference
  readonly layerName?: string
  readonly outdoors?: unknown
  readonly description: Labels
  readonly duration: number
}
export interface Example extends FileEntry, ProjectMetadata {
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
  tours?: 'tours.json'
  partial?: true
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
  const models = 'editor' in item && item.editor === 'stage-3d' && item.format === 'models-v2'
  const sequence = 'editor' in item && item.editor === 'stage-3d' && item.format === 'sequence-v1'
  check(!('format' in item) || models || sequence)
  if (sequence) {
    check(size(item.assetBytes!, 12 * MiB - item.bytes) && size(item.jsonBytes, 256 * 1024))
    check(item.outdoors === undefined && item.credits === undefined && item.tour === undefined)
  }
  if ('editor' in item && item.editor === 'stage-3d') {
    if (!sequence) check(models ? item.assetBytes === 0 || size(item.assetBytes!, 32 * MiB) : item.assetBytes === undefined)
    if (item.layerName !== undefined) check(typeof item.layerName === 'string' && item.layerName.length <= 160)
    if (item.outdoors !== undefined) check((item.outdoors as { version?: number } | null)?.version === 1)
    if (item.tour !== undefined) check(validId(item.tour?.id) && typeof item.tour.name === 'string' &&
      item.tour.name.length && item.tour.name.length <= 160)
  }
  check(size(item.bytes, block ? MiB : (models ? 24 : 12) * MiB) &&
    size(item.jsonBytes, block ? 2 * MiB : (models ? 48 : 32) * MiB))
  check(typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256))
  if ('audio' in item) {
    check('editor' in item && item.editor === 'stage-3d' && !item.format && item.duration <= 120000)
    const ref = item.audio
    check(ref && typeof ref === 'object' && Object.keys(ref).length === 3 &&
      typeof ref.sha256 === 'string' && /^[a-f0-9]{64}$/.test(ref.sha256) &&
      ref.file === item.id + '-' + ref.sha256 + '.mp3' &&
      size(ref.bytes, Math.min(8 * MiB, 12 * MiB - item.bytes)))
  }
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

// Optional display hints can roll out independently of the project files.
// Drop a malformed field without weakening validation of loadable content.
function displayFields(item: Example | Project) {
  const { tags, dimensions, ...project } = item
  const result: Example | Project = project
  const ids = new Set<string>()
  if (Array.isArray(tags) && tags.length > 0 && tags.length <= 12 && tags.every((tag: ProjectTag) => {
    if (!labels(tag) || !validId(tag.id) || tag.id.length > 32 || ids.has(tag.id)) return false
    ids.add(tag.id)
    return [tag.en, tag.es].every(s => s.length <= 40 && s === s.trim() && !/[\x00-\x1f\x7f]/.test(s))
  })) Object.assign(result, { tags: tags.map(({ id, en, es }) => ({ id, en, es })) })
  if (dimensions && [dimensions.width, dimensions.height].every(n => Number.isFinite(n) && n >= 1 && n <= 16384)) {
    Object.assign(result, { dimensions: { width: dimensions.width, height: dimensions.height } })
  }
  return result
}

export function parseDirectory(input: unknown): Directory {
  const data = input as Directory
  check(data?.version === 2 && (data.tours === undefined || data.tours === 'tours.json'))
  for (const list of [data.projects, data.blocks]) {
    check(Array.isArray(list) && list.length <= 64)
    const ids = new Set<string>()
    for (const item of list) {
      validate(item, list === data.blocks)
      check(!ids.has(item.id))
      ids.add(item.id)
      if ('editor' in item && item.editor === 'stage-3d' && item.tour && item.tour.id !== item.id) {
        check(!ids.has(item.tour.id))
        ids.add(item.tour.id)
      }
    }
  }
  return { ...data, projects: data.projects.map(displayFields) }
}
export function parseCatalog(input: unknown) {
  return parseDirectory(input).projects.filter((item): item is Project => item.editor === 'stage-3d')
}
export async function baseDirectory(signal: AbortSignal, revalidate = false) {
  const bytes = await download(root + 'projects.json', 65536, signal, undefined, revalidate)
  return parseDirectory(decode(bytes))
}
export async function directory(signal: AbortSignal, revalidate = false) {
  return extendDirectory(await baseDirectory(signal, revalidate), signal, revalidate)
}
export async function extendDirectory(index: Directory, signal: AbortSignal, revalidate = false) {
  if (!index.tours) return index
  // Only this fixed sibling may extend the index. Older clients can still
  // decode all entries in the base file during a staggered Pages rollout.
  let extra
  try {
    extra = decode(await download(root + 'tours.json', 65536, signal, undefined, revalidate)) as Directory
  } catch {
    signal.throwIfAborted()
    return { ...index, partial: true as const }
  }
  check(extra?.version === 2 && Array.isArray(extra.projects) && extra.projects.every(p => p?.editor === 'stage-3d'))
  // Keep the base directory and existing tour list readable by earlier clients.
  const sequences = (extra as Directory & { sequences?: Project[] }).sequences ?? []
  check(Array.isArray(sequences) && sequences.every(row => row?.format === 'sequence-v1'))
  const { projects } = parseDirectory({ version: 2, projects: [...extra.projects, ...sequences], blocks: [] })
  const byId = new Map(index.projects.map(project => [project.id, project]))
  for (const project of projects) {
    const previous = byId.get(project.id)
    check(!previous || (previous.editor === project.editor && previous.file === project.file))
    byId.set(project.id, project)
  }
  return parseDirectory({ ...index, projects: [...byId.values()] })
}
export async function catalog(signal: AbortSignal) {
  return parseCatalog(await directory(signal))
}
// v2 references existing immutable v1 scene files. 2D items are always v2.
function publisher(item: Entry) {
  validate(item)
  return 'editor' in item && item.editor === 'stage-3d' && !item.format ? base + 'v1/' : root
}
export function thumbnail(item: Entry) {
  return publisher(item) + item.thumbnail
}

export function transferBytes(item: Entry) {
  return item.bytes + ('editor' in item && item.editor === 'stage-3d' ? item.assetBytes ?? item.audio?.bytes ?? 0 : 0)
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

type Reference = { file: string; bytes: number; sha256: string }
async function verified(item: Reference, root: string, signal: AbortSignal, progress?: (n: number) => void) {
  const data = await download(root + item.file, item.bytes, signal, progress)
  check(data.length === item.bytes)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  check(Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === item.sha256)
  return data
}

// Only immutable strings survive an open. Pending fetches belong to their
// own cancellation group, so a canceled reader cannot poison another open.
const modelCache = new Map<string, string>()
let retained = 0
const maxEncoded = 32 * MiB

function encodeModel(bytes: Uint8Array & { toBase64?: () => string }) {
  if (bytes.toBase64) return bytes.toBase64()
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(raw)
}

async function modelData(ref: Reference, signal: AbortSignal, progress: (n: number) => void) {
  const key = ref.sha256 + ':' + ref.bytes
  const hit = modelCache.get(key)
  if (hit !== undefined) {
    modelCache.delete(key)
    modelCache.set(key, hit)
    progress(ref.bytes)
    return hit
  }
  const bytes = await verified(ref, 'https://remakelive.github.io/stage-assets/assets/', signal, progress)
  signal.throwIfAborted()
  const encoded = encodeModel(bytes)
  if (!modelCache.has(key)) {
    while (retained + encoded.length > maxEncoded || modelCache.size >= 256) {
      const oldest = modelCache.keys().next().value!
      retained -= modelCache.get(oldest)!.length
      modelCache.delete(oldest)
    }
    modelCache.set(key, encoded)
    retained += encoded.length
  }
  return encoded
}

async function models(value: unknown, item: Project, signal: AbortSignal, progress?: (n: number) => void) {
  const data = value as { version: number; models: (string | Reference)[] }
  check(data?.version === 2 && Array.isArray(data.models) && data.models.length <= 2048)
  const external = new Set<string>()
  let expected = 0
  for (const ref of data.models) {
    if (typeof ref === 'string') continue
    check(ref && typeof ref === 'object' && Object.keys(ref).length === 3 && typeof ref.file === 'string' &&
      ref.file.length <= 164 && /^(?:[a-z0-9]+-)*[a-z0-9]+\.glb$/.test(ref.file) &&
      size(ref.bytes, 8 * MiB) && typeof ref.sha256 === 'string' && /^[a-f0-9]{64}$/.test(ref.sha256) &&
      !external.has(ref.file))
    expected += ref.bytes
    external.add(ref.file)
  }
  check(expected === item.assetBytes && external.size <= 16)
  if (!external.size) return
  let received = item.bytes
  // Share one cursor so at most four GLBs are in flight, with cancellation
  // across siblings on the first error. Keep indices and cumulative progress.
  const stop = new AbortController()
  const pending = AbortSignal.any([signal, stop.signal])
  const entries = data.models.entries()
  async function nextModel() {
    for (const [index, ref] of entries) {
      if (typeof ref === 'string') continue
      pending.throwIfAborted()
      let previous = 0
      data.models[index] = await modelData(ref, pending, n => {
        received += n - previous
        previous = n
        progress?.(received)
      })
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(external.size, 4) }, nextModel))
  } finally { stop.abort() }
}

export interface Chapter {
  project: Project
  duration: number
  shots: unknown[]
  fadeIn: number
  fadeOut: number
}

type ParseProject = (source: Uint8Array, signal: AbortSignal) => Promise<unknown>

export async function projectData(item: Entry, signal: AbortSignal, progress?: (n: number) => void, parse?: ParseProject): Promise<unknown> {
  const data = await verified(item, publisher(item), signal, progress)
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const raw = await read(stream, item.jsonBytes, signal)
  check(raw.length === item.jsonBytes)
  const value = parse && raw.length >= MiB ? await parse(raw, signal) : decode(raw)
  signal.throwIfAborted()
  if ('editor' in item && item.editor === 'stage-3d') {
    if (item.format === 'sequence-v1') {
      const { version, chapters, background } = value as { version: number; chapters: Chapter[]; background: string }
      check(typeof background === 'string' && /^#[0-9a-f]{6}$/i.test(background))
      check(version === 1 && Array.isArray(chapters) && chapters.length >= 2 && chapters.length <= 8)
      let bytes = 0, expanded = item.jsonBytes, duration = 0
      const ids = new Set([item.id])
      for (const chapter of chapters) {
        const { project, duration: ms, fadeIn, fadeOut } = chapter
        validate(project)
        check(project.editor === 'stage-3d' && !project.format && !project.audio && !ids.has(project.id))
        ids.add(project.id)
        check(size(ms, project.duration) && ms >= 16 && [fadeIn, fadeOut].every(n => Number.isInteger(n) && n >= 0))
        check(fadeIn + fadeOut <= ms && Array.isArray(chapter.shots) && chapter.shots.length > 0 && chapter.shots.length <= 1024)
        bytes += project.bytes
        expanded += project.jsonBytes
        duration += ms
      }
      check(bytes === item.assetBytes && expanded <= 32 * MiB && duration === item.duration)
      // Only resolve the chosen sequence, after checking its full budget.
      let received = item.bytes
      const parts = []
      for (const { project, duration, shots, fadeIn, fadeOut } of chapters) {
        signal.throwIfAborted()
        const data = await projectData(project, signal, n => progress?.(received + n), parse)
        parts.push({ project, duration, shots, fadeIn, fadeOut, data })
        received += project.bytes
      }
      return { parts, background }
    }
    if (item.format === 'models-v2') await models(value, item, signal, progress)
    if (item.outdoors !== undefined) {
      // Keep the original v1 downloads addressable by their digests. Only
      // decorate this fresh parse. Both editors validate the full environment
      // including referenced glTF surfaces before creating a renderer.
      const props = (value as { props?: { atmosphere?: { outdoors?: unknown } } })?.props
      check(props && typeof props === 'object' && !Array.isArray(props))
      const sky = props.atmosphere ??= {}
      check(sky && typeof sky === 'object' && !Array.isArray(sky) && sky.outdoors === undefined)
      sky.outdoors = structuredClone(item.outdoors)
    }
    if (item.audio) {
      // Keep the immutable v1 JSON unchanged. Only the loader can supply a
      // Uint8Array to the adapter, including across the Studio worker boundary.
      check(value && typeof value === 'object' && !Array.isArray(value) && !('audio' in value))
      const audio = await verified(item.audio, root, signal, n => progress?.(item.bytes + n))
      signal.throwIfAborted()
      return { ...value, audio }
    }
  }
  return value
}

// A Pages rollout can retire a digest while the editor is still open. Retry
// only that case, once, with the same ID and editor from a revalidated index.
export async function loadEntry(
  item: Entry,
  signal: AbortSignal,
  progress?: (received: number, entry: Entry) => void,
  parse?: ParseProject,
): Promise<{ data: unknown; entry: Entry; revised?: Directory }> {
  const read = (entry: Entry) => {
    signal.throwIfAborted()
    progress?.(0, entry)
    return projectData(entry, signal, (n) => progress?.(n, entry), parse)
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
    if (!entry) throw error
    // A publisher can retire a soundtrack without changing the scene digest.
    // A partial index cannot confirm whether the sound was removed.
    const changedAudio = 'audio' in item && item.audio && !('partial' in revised && revised.partial) &&
      (!('audio' in entry) || entry.audio?.file !== item.audio.file)
    if (entry.file === item.file && !changedAudio) throw error
    return { entry, revised, data: await read(entry) }
  }
}

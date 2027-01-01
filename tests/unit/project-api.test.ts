import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import {
  catalog,
  directory,
  transferBytes,
  loadEntry,
  parseCatalog,
  parseDirectory,
  projectData,
  thumbnail,
  type Project,
} from '../../playground/src/project-api.ts'

import { readSource } from '../../playground/src/examples.ts'

const root = 'https://remakelive.github.io/stage-assets/api/v1/'
const json = JSON.stringify({ version: 1, name: 'A future project' })
const body = gzipSync(json)
const sha256 = createHash('sha256').update(body).digest('hex')
const title = { en: 'Garden', es: 'Jardín' }
const row: Project = {
  id: 'garden-4',
  title,
  description: title,
  editor: 'stage-3d',
  duration: 4000,
  thumbnail: 'garden-4.webp',
  encoding: 'gzip',
  bytes: body.length,
  jsonBytes: json.length,
  sha256,
  file: 'garden-4-' + sha256 + '.bin',
}
const index = { version: 2, projects: [row], blocks: [] }
const response = (data = body) => new Response(new Uint8Array(data))
afterEach(() => vi.unstubAllGlobals())

test('discover metadata before asking for one validated compressed project', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(index)).mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', request)
  const { signal } = new AbortController()
  const [item] = await catalog(signal)
  expect(thumbnail(item!)).toBe(root + row.thumbnail)
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith(root.replace('/v1/', '/v2/') + 'projects.json', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal,
  })
  const onBytes = vi.fn()
  expect(await projectData(item!, signal, onBytes)).toEqual(JSON.parse(json))
  expect(onBytes).toHaveBeenLastCalledWith(body.length)
  expect(request).toHaveBeenLastCalledWith(
    root + row.file,
    expect.objectContaining({ redirect: 'error', signal }),
  )
})

test('reject wrong protocol, duplicate IDs, arbitrary destinations, unsupported scenes and size claims', () => {
  for (const invalid of [
    { version: 2, projects: [] },
    { ...index, projects: [row, row] },
  ]) {
    expect(() => parseCatalog(invalid)).toThrow()
  }
  for (const changes of [
    { id: '../outside' },
    { file: 'https://invalid.example/bad' },
    { thumbnail: '//elsewhere' },
    { title: { en: 'Only' } },
    { editor: 'vue' },
    { encoding: 'raw' },
    { bytes: 12 * 1024 ** 2 + 1 },
    { jsonBytes: 33 * 1024 ** 2 },
    { duration: -1 },
    { sha256: 'g'.repeat(64) },
  ]) {
    expect(() => parseCatalog({ ...index, projects: [{ ...row, ...changes }] })).toThrow()
  }
})

test('v1 durations fit a finite Stage scene including both endpoints', () => {
  const parse = (duration: number) => parseCatalog({ ...index, projects: [{ ...row, duration }] })
  for (const n of [1, 15, 16.5, 3600001]) expect(() => parse(n)).toThrow()
  for (const n of [16, 3600000]) expect(parse(n)[0]?.duration).toBe(n)
})

test('cap streams, check both lengths and reject corrupt content or an aborted read', async () => {
  const job = new AbortController()
  const request = vi.fn(() => response())
  vi.stubGlobal('fetch', request)
  await expect(projectData({ ...row, file: '../elsewhere' }, job.signal)).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
  for (const field of ['bytes', 'jsonBytes'] as const) {
    for (const offset of [-1, 1]) {
      await expect(projectData({ ...row, [field]: row[field] + offset }, job.signal)).rejects.toThrow()
    }
  }
  request.mockReturnValueOnce(response(Buffer.alloc(body.length)))
  await expect(projectData(row, job.signal)).rejects.toThrow('Unsupported')
  request.mockReturnValueOnce(response(Buffer.alloc(65537)))
  await expect(catalog(job.signal)).rejects.toThrow()
  await expect(projectData(row, job.signal, () => job.abort())).rejects.toMatchObject({ name: 'AbortError' })
})

test('separate typed scenes from source projects and reusable blocks', async () => {
  const example = {
    ...row,
    editor: 'stage-2d',
    id: 'field',
    duration: null,
    category: title,
    thumbnail: 'field.jpg',
    file: 'field-' + sha256 + '.bin',
  } as const
  const block = {
    id: 'captionBar',
    title,
    thumbnail: 'block-captionBar.jpg',
    file: 'block-captionBar-' + sha256 + '.bin',
    bytes: body.length,
    jsonBytes: json.length,
    encoding: 'gzip',
    sha256,
  } as const
  const combined = { version: 2, projects: [row, example], blocks: [block] }
  expect(parseCatalog(combined)).toEqual([row])
  expect(parseDirectory(combined)).toEqual(combined)
  for (const invalid of [
    { ...combined, version: 1 },
    { ...combined, blocks: [example] },
    { ...combined, projects: [block] },
    { ...combined, projects: [{ ...example, category: null }] },
    { ...combined, projects: [{ ...example, thumbnail: '../field.jpg' }] },
    { ...combined, blocks: [block, block] },
    { ...combined, blocks: [{ ...block, bytes: 1024 ** 2 + 1 }] },
    { ...combined, blocks: [{ ...block, signal: { name: 'go' } }] },
  ])
    expect(() => parseDirectory(invalid)).toThrow()

  const request = vi.fn(() => response())
  vi.stubGlobal('fetch', request)
  for (const item of [example, block]) {
    await projectData(item, new AbortController().signal)
    expect(request).toHaveBeenLastCalledWith(
      root.replace('/v1/', '/v2/') + item.file,
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
  }
})

test('editable source envelopes allow Vue and samples only, never external audio or compiled artifacts', () => {
  const scene = { id: 'intro', start: 'load', layers: [{ id: 'tile', component: 'tile' }] }
  const document = {
    version: 1,
    width: 960,
    height: 540,
    components: { tile: { source: '<template>Hello</template>' } },
    scenes: [scene],
  }
  const source = { version: 1, document, samples: [{ signal: 'hello', data: {} }] }
  expect(readSource(source, null)).toEqual(source)
  expect(() => readSource(source, 500)).toThrow()
  const timed = { ...source, document: { ...document, scenes: [{ ...scene, duration: 500 }] } }
  expect(readSource(timed, 500)).toEqual(timed)
  expect(() => readSource(timed, null)).toThrow()
  const remote = {
    ...document,
    scenes: [{ ...scene, audio: [{ id: 'audio', src: 'https://invalid.example/music.wav' }] }],
  }
  for (const invalid of [
    { ...source, version: 2 },
    { ...source, document: remote },
    { ...source, start: remote },
    { ...source, modules: {} },
    { ...source, samples: [{}] },
    { ...source, document: { ...document, components: { tile: { code: 'not Vue' } } } },
  ])
    expect(() => readSource(invalid)).toThrow()
})

test('a missing file revalidates once, using replacement metadata and the original signal', async () => {
  const { signal } = new AbortController()
  const hash = '0'.repeat(64)
  const old = { ...row, sha256: hash, file: row.id + '-' + hash + '.bin', bytes: 1, duration: 500 }
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', request)
  const progress = vi.fn()
  const result = await loadEntry(old, signal, progress)
  expect(result).toEqual({ entry: row, data: JSON.parse(json), revised: index })
  expect(progress).toHaveBeenCalledWith(0, old)
  expect(progress).toHaveBeenCalledWith(0, row)
  expect(progress).toHaveBeenLastCalledWith(row.bytes, row)
  expect(request.mock.calls.map((args) => args[0])).toEqual([
    root + old.file,
    root.replace('/v1/', '/v2/') + 'projects.json',
    root + row.file,
  ])
  expect(request.mock.calls[1]![1]).toMatchObject({
    signal,
    cache: 'no-cache',
    credentials: 'omit',
    redirect: 'error',
  })
})

test('no retry for unchanged, removed, or changed-editor IDs, no loop after a second 404', async () => {
  const { signal } = new AbortController()
  const missing = () => new Response(null, { status: 404 })
  const hash = '1'.repeat(64)
  const newer = { ...row, sha256: hash, file: row.id + '-' + hash + '.bin' }
  for (const projects of [
    [],
    [row],
    [{ ...newer, editor: 'stage-2d', category: title, thumbnail: row.id + '.jpg' }],
    [newer],
  ]) {
    const request = vi
      .fn()
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ ...index, projects }))
      .mockResolvedValueOnce(missing())
    vi.stubGlobal('fetch', request)
    await expect(loadEntry(row, signal)).rejects.toThrow('not found')
    expect(request).toHaveBeenCalledTimes(projects[0] === newer ? 3 : 2)
  }
})

test('integrity errors, server errors and cancellation do not fetch a replacement', async () => {
  for (const result of [response(Buffer.alloc(row.bytes)), new Response(null, { status: 500 })]) {
    const request = vi.fn().mockResolvedValueOnce(result)
    vi.stubGlobal('fetch', request)
    await expect(loadEntry(row, new AbortController().signal)).rejects.toThrow('Unsupported')
    expect(request).toHaveBeenCalledTimes(1)
  }
  const job = new AbortController()
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockImplementationOnce(() => {
      job.abort()
      return Response.json(index)
    })
  vi.stubGlobal('fetch', request)
  await expect(loadEntry(row, job.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(request).toHaveBeenCalledTimes(2)
})

test('discover tours from a fixed supplement, deduplicate legacy rows and keep the base on a missing supplement', async () => {
  const signal = new AbortController().signal
  const advertised = { ...index, tours: 'tours.json' }
  const legacy = { ...row, tour: { id: 'garden-tour', name: 'Garden' } }
  const tour = { ...row, format: 'models-v2', assetBytes: 600000, id: 'new-tour',
    file: 'new-tour-' + sha256 + '.bin', thumbnail: 'new-tour.webp' }
  const request = vi.fn().mockResolvedValueOnce(Response.json(advertised))
    .mockResolvedValueOnce(Response.json({ version: 2, projects: [legacy, tour] }))
    .mockResolvedValueOnce(Response.json(advertised)).mockResolvedValueOnce(new Response('', { status: 404 }))
  vi.stubGlobal('fetch', request)
  const full = await directory(signal)
  expect(full.projects).toEqual([legacy, tour])
  expect(transferBytes(full.projects[1]!)).toBe(tour.bytes + tour.assetBytes)
  expect(thumbnail(full.projects[1]!)).toBe(root.replace('/v1/', '/v2/') + 'new-tour.webp')
  expect((await directory(signal)).projects).toEqual([row])
  expect(() => parseDirectory({ ...index, tours: 'https://other.example/list' })).toThrow()
  expect(() => parseDirectory({ ...index, projects: [legacy, { ...tour, tour: legacy.tour }] })).toThrow()
  for (const patch of [{ assetBytes: -1 }, { assetBytes: 32 * 1024 ** 2 + 1 }, { bytes: 24 * 1024 ** 2 + 1 },
    { jsonBytes: 48 * 1024 ** 2 + 1 }, { format: 'code' }]) {
    expect(() => parseDirectory({ ...index, projects: [{ ...tour, ...patch }] })).toThrow()
  }
})

test('verify selected shared model bytes before reconstructing the self-contained scene', async () => {
  const bytes = Buffer.from('test data')
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  const model = { file: 'new-asset.glb', sha256: digest(bytes), bytes: bytes.length }
  const pack = (ref: typeof model) => {
    const json = JSON.stringify({ version: 2, models: [ref] })
    const data = gzipSync(json), sha256 = digest(data)
    const entry: Project = { ...row, format: 'models-v2', assetBytes: bytes.length, sha256,
      file: row.id + '-' + sha256 + '.bin', bytes: data.length, jsonBytes: json.length }
    const request = vi.fn().mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response(bytes))
    vi.stubGlobal('fetch', request)
    return { request, entry }
  }
  const signal = new AbortController().signal
  const { request, entry } = pack(model)
  const progress = vi.fn()
  expect(await projectData(entry, signal, progress)).toEqual({ version: 2, models: [bytes.toString('base64')] })
  expect(request.mock.calls[1]?.[0]).toBe('https://remakelive.github.io/stage-assets/assets/new-asset.glb')
  expect(progress).toHaveBeenLastCalledWith(transferBytes(entry))
  const second = pack({ ...model, file: 'same-content.glb' })
  const repeat = vi.fn()
  expect(await projectData(second.entry, signal, repeat)).toEqual({ version: 2, models: [bytes.toString('base64')] })
  expect(second.request).toHaveBeenCalledTimes(1)
  expect(repeat).toHaveBeenLastCalledWith(transferBytes(second.entry))
  const changed = pack({ ...model, sha256: '0'.repeat(64) })
  await expect(projectData(changed.entry, signal)).rejects.toThrow()
  expect(changed.request).toHaveBeenCalledTimes(2)
  for (const patch of [{ file: 'https://other.example/asset.glb' }, { file: '../x.glb' }, { bytes: 5 }]) {
    const invalid = pack({ ...model, ...patch })
    await expect(projectData(invalid.entry, signal)).rejects.toThrow()
    expect(invalid.request).toHaveBeenCalledTimes(1)
  }
  await expect(projectData(pack({ ...model, sha256: '0'.repeat(64) }).entry, signal)).rejects.toThrow()
})

test('supplemental outdoor settings preserve the base atmosphere, digest and directory', async () => {
  const settings = { version: 1, rain: .4 }
  const load = (atmosphere: object) => {
    const json = JSON.stringify({ props: { atmosphere } })
    const data = gzipSync(json), sha256 = createHash('sha256').update(data).digest('hex')
    const item = { ...row, outdoors: settings, bytes: data.length, jsonBytes: json.length, sha256,
      file: row.id + '-' + sha256 + '.bin' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(data)))
    return projectData(item, new AbortController().signal)
  }
  const data = await load({ sky: '#ffeeaa' }) as { props: { atmosphere: { outdoors: unknown } } }
  expect(data.props.atmosphere).toEqual({ sky: '#ffeeaa', outdoors: settings })
  expect(data.props.atmosphere.outdoors).not.toBe(settings)
  await expect(load({ outdoors: settings })).rejects.toThrow()
  expect(() => parseDirectory({ version: 2, blocks: [], projects: [{ ...row, outdoors: { version: 2 } }] })).toThrow()
})

test('model sharing caps concurrent reads, preserves indices and reports aggregate bytes', async () => {
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  for (const total of [16, 17]) {
    const files = Array.from({ length: total }, (_, i) => Buffer.from([i]))
    const models = files.map((data, index) => ({ file: 'tree-' + index + '.glb', bytes: 1, sha256: digest(data) }))
    const json = JSON.stringify({ version: 2, models })
    const bytes = gzipSync(json), sha256 = digest(bytes)
    const entry: Project = { ...row, format: 'models-v2', assetBytes: total, sha256,
      file: row.id + '-' + sha256 + '.bin', bytes: bytes.length, jsonBytes: json.length }
    let active = 0, maximum = 0
    const request = vi.fn(async (url: string) => {
      const id = Number(/tree-(\d+)/.exec(url)![1])
      maximum = Math.max(maximum, ++active)
      await new Promise(resolve => setTimeout(resolve, id % 2 ? 1 : 5))
      active--
      return response(files[id]!)
    }).mockResolvedValueOnce(response(bytes))
    vi.stubGlobal('fetch', request)
    const progress: number[] = []
    const result = projectData(entry, new AbortController().signal, n => progress.push(n))
    if (total > 16) {
      await expect(result).rejects.toThrow()
      expect(request).toHaveBeenCalledTimes(1)
      continue
    }
    expect(await result).toEqual({ version: 2, models: files.map(data => data.toString('base64')) })
    expect(maximum).toBe(4)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(progress.at(-1)).toBe(transferBytes(entry))
  }
})

test('optional display hints are bounded independently of immutable file validation', () => {
  const dimensions = { width: 1234, height: 800 }
  const tag = { id: 'paper', en: 'Paper', es: 'Papel' }
  const parse = (hints: object) => parseDirectory({ ...index, projects: [{ ...row, ...hints }] }).projects[0]
  expect(parse({})).toEqual(row)
  expect(parse({ tags: [tag], dimensions })).toEqual({ ...row, tags: [tag], dimensions })
  for (const tags of [null, {}, [null], [tag, tag], [{ ...tag, id: '../path' }], [{ ...tag, es: ' ' }],
    [{ ...tag, en: 'x'.repeat(41) }], Array.from({ length: 13 }, (_, i) => ({ ...tag, id: 't' + i }))]) {
    expect(parse({ tags, dimensions })).toEqual({ ...row, dimensions })
  }
  for (const bad of [null, { width: 1 }, { width: 0, height: 1 }, { width: 2, height: 16385 }]) {
    expect(parse({ dimensions: bad, tags: [tag] })).toEqual({ ...row, tags: [tag] })
  }
  expect(() => parse({ tags: [tag], file: 'unknown' })).toThrow()
})

test('verified model reuse is bounded and cancellation does not admit a failed fetch', async () => {
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  const read = async (offset: number, abort?: AbortController) => {
    const files = Array.from({ length: 16 }, (_, i) => Buffer.from('bounded-model-' + (offset + i)))
    const models = files.map((data, i) => ({ file: 'model-' + i + '.glb', bytes: data.length, sha256: digest(data) }))
    const json = JSON.stringify({ version: 2, models })
    const bytes = gzipSync(json), sha256 = digest(bytes)
    const entry: Project = { ...row, format: 'models-v2', assetBytes: files.reduce((n, file) => n + file.length, 0),
      file: row.id + '-' + sha256 + '.bin', sha256, bytes: bytes.length, jsonBytes: json.length }
    const request = vi.fn(async (url: string) => {
      abort?.abort()
      return response(files[Number(/model-(\d+)/.exec(url)![1])]!)
    }).mockResolvedValueOnce(response(bytes))
    vi.stubGlobal('fetch', request)
    const job = projectData(entry, (abort ?? new AbortController()).signal)
    if (abort) await expect(job).rejects.toMatchObject({ name: 'AbortError' })
    else expect(await job).toEqual({ version: 2, models: files.map(file => file.toString('base64')) })
    return request.mock.calls.length - 1
  }
  await read(0, new AbortController())
  expect(await read(0)).toBe(16)
  expect(await read(0)).toBe(0)
  for (let i = 1; i <= 16; i++) await read(i * 16)
  expect(await read(0)).toBe(16)
})

test('sequence recipes resolve only on demand and check all existing v1 rows before fetching any', async () => {
  const signal = new AbortController().signal
  const chapters = ['west', 'east'].map(id => ({
    project: { ...row, id, thumbnail: id + '.webp', file: id + '-' + row.sha256 + '.bin' },
    duration: 2000, fadeIn: 0, fadeOut: 300, shots: [{ at: 0, from: [0,1,3], to: [0,0,0] }],
  }))
  function recipe(parts: unknown[]) {
    const raw = JSON.stringify({ version: 1, background: '#fedcba', chapters: parts })
    const data = gzipSync(raw)
    const hash = createHash('sha256').update(data).digest('hex')
    const item: Project = { ...row, id: 'pair', format: 'sequence-v1', thumbnail: 'pair.webp',
      file: 'pair-' + hash + '.bin', bytes: data.length, sha256: hash, jsonBytes: Buffer.byteLength(raw), assetBytes: body.length * 2 }
    return { item, data }
  }
  const { item, data } = recipe(chapters)
  const request = vi.fn().mockResolvedValueOnce(Response.json({ ...index, tours: 'tours.json' }))
    .mockResolvedValueOnce(Response.json({ version: 2, projects: [], sequences: [item] }))
    .mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response()).mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', request)
  const rows = await catalog(signal)
  expect(rows.map(r => r.id)).toEqual([row.id, 'pair'])
  expect(request).toHaveBeenCalledTimes(2)
  expect(transferBytes(item)).toBe(data.length + 2 * body.length)
  const progress = vi.fn()
  expect(await projectData(rows[1]!, signal, progress)).toMatchObject({
    background: '#fedcba', parts: chapters.map(c => ({ ...c, data: JSON.parse(json) })),
  })
  expect(progress).toHaveBeenLastCalledWith(transferBytes(item))
  expect(request).toHaveBeenLastCalledWith(root + chapters[1]!.project.file, expect.anything())
  const last = chapters[1]!
  for (const patch of [
    { duration: 3000 }, { fadeIn: -1 }, { fadeOut: 2001 }, { shots: [] },
    { project: item }, { project: chapters[0]!.project },
    { project: { ...last.project, bytes: 1 } }, { project: { ...last.project, jsonBytes: 32 * 1024 ** 2 } },
    { project: { ...last.project, file: '../remote' } },
  ]) {
    const invalid = recipe([chapters[0], { ...last, ...patch }])
    request.mockClear().mockResolvedValueOnce(response(invalid.data))
    await expect(projectData(invalid.item, signal)).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(1)
  }
})

test('MP3 supplements stay on the publisher and are only fetched after opening the verified scene', async () => {
  const signal = new AbortController().signal
  const bytes = Buffer.from('binary sidecar')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const audio = { file: row.id + '-' + digest + '.mp3', sha256: digest, bytes: bytes.length }
  const item = { ...row, audio }
  const request = vi.fn().mockResolvedValueOnce(Response.json({ ...index, tours: 'tours.json' }))
    .mockResolvedValueOnce(Response.json({ version: 2, projects: [item] }))
    .mockResolvedValueOnce(response()).mockResolvedValueOnce(response(bytes))
  vi.stubGlobal('fetch', request)
  const [found] = await catalog(signal)
  expect(found).toEqual(item)
  expect(request).toHaveBeenCalledTimes(2)
  const progress = vi.fn()
  expect(await projectData(found!, signal, progress)).toEqual({ ...JSON.parse(json), audio: new Uint8Array(bytes) })
  expect(transferBytes(item)).toBe(body.length + bytes.length)
  expect(progress).toHaveBeenLastCalledWith(transferBytes(item))
  expect(request).toHaveBeenLastCalledWith(root.replace('/v1/', '/v2/') + audio.file,
    { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal })
  for (const invalid of [
    { audio: null }, { audio: { ...audio, url: 'https://example.org' } },
    { audio: { ...audio, file: '../' + audio.file } }, { audio: { ...audio, sha256: '0'.repeat(64) } },
    { audio: { ...audio, bytes: 0 } }, { audio: { ...audio, bytes: 8 * 1024 ** 2 + 1 } },
    { bytes: 12 * 1024 ** 2 }, { duration: 120001 }, { format: 'models-v2', assetBytes: 0 },
    { editor: 'stage-2d', thumbnail: row.id + '.jpg', category: title },
  ]) {
    expect(() => parseDirectory({ ...index, projects: [{ ...item, ...invalid }] })).toThrow()
  }
})

test('abort or reject a broken soundtrack, retry once for a changed audio digest only on 404', async () => {
  const signal = new AbortController().signal
  const sha = '0'.repeat(64)
  const old = { ...row, audio: { file: row.id + '-' + sha + '.mp3', sha256: sha, bytes: body.length } }
  const fresh = { ...row, audio: { file: row.id + '-' + sha256 + '.mp3', sha256, bytes: body.length } }
  const request = vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', request)
  await expect(loadEntry(old, signal)).rejects.toThrow('Unsupported')
  expect(request).toHaveBeenCalledTimes(2)
  const controller = new AbortController()
  request.mockResolvedValueOnce(response()).mockResolvedValueOnce(response())
  await expect(projectData(fresh, controller.signal, n => {
    if (n > row.bytes) controller.abort()
  })).rejects.toMatchObject({ name: 'AbortError' })
  request.mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ ...index, tours: 'tours.json' }))
    .mockResolvedValueOnce(Response.json({ version: 2, projects: [fresh] }))
    .mockResolvedValueOnce(response()).mockResolvedValueOnce(response())
  expect((await loadEntry(old, signal)).entry).toEqual(fresh)
})

test('a retired soundtrack can leave the same scene silent after revalidation', async () => {
  const signal = new AbortController().signal
  const cached = { ...row, audio: { file: row.id + '-' + sha256 + '.mp3', sha256, bytes: body.length } }
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const missing = () => new Response(null, { status: 404 })
  const revalidate = (supplement: Response) => request.mockResolvedValueOnce(response())
    .mockResolvedValueOnce(missing())
    .mockResolvedValueOnce(Response.json({ ...index, tours: 'tours.json' }))
    .mockResolvedValueOnce(supplement)

  for (const stale of [missing(), Response.json({ version: 2, projects: [cached] })]) {
    revalidate(stale)
    await expect(loadEntry(cached, signal)).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(4)
    request.mockClear()
  }

  revalidate(Response.json({ version: 2, projects: [row] })).mockResolvedValueOnce(response())
  const result = await loadEntry(cached, signal)
  expect(result.entry).toEqual(row)
  expect(result.data).toEqual(JSON.parse(json))
  expect(request).toHaveBeenCalledTimes(5)
  expect(request).toHaveBeenLastCalledWith(root + row.file, expect.objectContaining({ signal }))
})

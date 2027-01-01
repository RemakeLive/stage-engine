import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import {
  catalog,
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

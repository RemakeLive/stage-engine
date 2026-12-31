import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import {
  catalog,
  parseCatalog,
  projectData,
  thumbnail,
  type Project,
} from '../../playground/src/project-api.ts'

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
const index = { version: 1, projects: [row] }
const response = (data = body) => new Response(new Uint8Array(data))
afterEach(() => vi.unstubAllGlobals())

test('discover metadata before asking for one validated compressed project', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(index)).mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', request)
  const { signal } = new AbortController()
  const [item] = await catalog(signal)
  expect(thumbnail(item!)).toBe(root + row.thumbnail)
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith(root + 'projects.json', {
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

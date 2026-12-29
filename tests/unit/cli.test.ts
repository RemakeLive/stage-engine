import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { link, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { expect, test } from 'vitest'

const cli = join(import.meta.dirname, '../../src/cli.ts')

async function run(args: string[], input = '', cwd?: string) {
  const child = spawn(process.execPath, ['--experimental-strip-types', cli, ...args], { cwd })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  child.stdin.end(input)
  const [status] = await once(child, 'close')
  return { status, stdout, stderr }
}

test('the CLI rejects ambiguous destinations before contacting the editor or writing a file', async () => {
  expect((await run(['call', 'seek', '{"time":500}', '--url'])).stderr).toContain('URL')
  expect((await run(['pipe', 'file.json', '--url', 'http://localhost:4180/control'])).stderr).toContain('--url')
  expect((await run(['edit', 'file.json', 'new_document', '{}', 'extra'])).stderr).toContain('Argumentos inesperados')
  expect((await run(['unknown'])).status).toBe(1)
})

test('a file pipe reports conflicts until get_document reloads the latest valid revision', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'stage-cli-'))
  const file = join(cwd, 'project.json')
  expect((await run(['new', file])).status).toBe(0)
  const child = spawn(process.execPath, ['--experimental-strip-types', cli, 'pipe', file])
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const request = async (id: number, changes?: object) => {
    const command = changes ? { name: 'update_document', args: { changes } } : { name: 'get_document' }
    child.stdin.write(JSON.stringify({ id, ...command }) + '\n')
    const reply = JSON.parse((await lines.next()).value!)
    expect(reply.id).toBe(id)
    return reply
  }
  try {
    const original = (await request(1)).result
    expect((await run(['edit', file, 'update_document', '{"changes":{"name":"Proyecto QA"}}'])).status).toBe(0)
    const changed = await readFile(file, 'utf8')
    expect((await request(2, { width: 1280 })).error).toContain('get_document')
    expect(await readFile(file, 'utf8')).toBe(changed)
    expect((await request(3)).result.name).toBe('Proyecto QA')
    expect((await request(4, { width: 1280 })).result).toEqual({ ok: true })
    expect((await request(5, { height: 720 })).result).toEqual({ ok: true })
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ name: 'Proyecto QA', width: 1280, height: 720 })

    const replacement = JSON.stringify({ ...original, name: 'Replacement' })
    await writeFile(file + '.tmp', replacement)
    await rename(file + '.tmp', file)
    expect((await request(6, { width: 400 })).error).toContain('get_document')
    expect(await readFile(file, 'utf8')).toBe(replacement)
    await unlink(file)
    expect((await request(7, { width: 400 })).error).toContain('get_document')
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
    await writeFile(file, '{')
    expect((await request(8)).error).toBeTruthy()
    expect((await request(9, { width: 400 })).error).toContain('get_document')
    expect(await readFile(file, 'utf8')).toBe('{')
    await writeFile(file, replacement)
    expect((await request(10)).result.name).toBe('Replacement')
    expect((await request(11, { width: 400 })).result).toEqual({ ok: true })
  } finally {
    child.stdin.end()
    await closed
    await rm(cwd, { recursive: true, force: true })
  }
})

test('file commands resolve paths from the caller and pipe validates each request independently', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'stage-cli-'))
  try {
    const file = 'proyecto local.json'
    expect((await run(['new', file], '', cwd)).status).toBe(0)
    expect((await run(['edit', file, 'update_document', '-'], '{"changes":{"name":"Señal 🎬"}}', cwd)).status).toBe(0)
    const saved = await readFile(join(cwd, file), 'utf8')
    const repeated = await run(['new', file], '', cwd)
    expect(repeated.status).toBe(1)
    expect(repeated.stderr).toContain('Ya existe')
    expect(await readFile(join(cwd, file), 'utf8')).toBe(saved)
    await link(join(cwd, file), join(cwd, 'alias.html'))
    expect((await run(['build', file, 'alias.html'], '', cwd)).stderr).toContain('conservar el proyecto')
    const reply = await run(['pipe', file], [
      '{"id":1,"name":"get_document","args":{"sources":"no"}}',
      '{"id":2,"name":"update_document","args":{"changes":{"width":0}}}',
      '{"id":4,"name":["new_document"]}',
      '{"id":3,"name":"get_document","args":{"sources":true}}',
    ].join('\n'), cwd)
    expect(reply.status).toBe(0)
    expect(reply.stdout.trim().split('\n').map(line => JSON.parse(line))).toMatchObject([
      { id: 1, error: expect.stringContaining('sources') },
      { id: 2, error: expect.any(String) },
      { id: 4, error: expect.any(String) },
      { id: 3, result: { name: 'Señal 🎬' } },
    ])
    expect(await readFile(join(cwd, file), 'utf8')).toBe(saved)
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
})

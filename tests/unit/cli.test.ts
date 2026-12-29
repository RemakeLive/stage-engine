import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { link, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

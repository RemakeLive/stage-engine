#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { checkArgs, commands, editDocument, emptyDocument, layerControls } from './control/commands.ts'
import { validateDocument, type StageDocument } from './index.ts'

const help = `stage-engine <orden>

  new <archivo.json>                       Crea un documento vacío; no reemplaza un archivo existente
  validate <archivo.json>                  Comprueba un documento
  edit <archivo.json> <comando> [json]     Aplica un comando al archivo
  build <archivo.json> <salida.html>       Compila un HTML que funciona sin conexión
  frames <directorio> [json] [--url <url>] Captura PNGs de la secuencia abierta; opciones start, end, fps y width
  video <archivo.mp4|webm> [json] [--url <url>] Codifica con FFmpeg; opciones de frames y audio (true por defecto)
  --version                                Muestra la versión instalada
  commands                                 Lista los comandos y sus argumentos en JSON
  call <comando> [json] [--url <url>]      Ejecuta un comando en el editor abierto
  pipe [--url <url>]                       Lee { "id", "name", "args" } por línea y responde { "id", "result" } o { "id", "error" }
  pipe <archivo.json>                      Lo mismo, pero edita el archivo sin abrir el editor

Usa - como json para leerlo de la entrada estándar. La url es http://localhost:4180/control si se omite.`

function parseArgs(argv: string[]) {
  const option = argv.indexOf('--url')
  let url = 'http://localhost:4180/control'
  if (option !== -1) {
    const value = required(argv[option + 1], 'la URL del editor')
    if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) throw new Error('Se esperaba una URL HTTP o HTTPS para --url')
    url = value
    argv.splice(option, 2)
  }
  const [order, ...rest] = argv
  const limits = new Map([['new', 1], ['validate', 1], ['edit', 3], ['build', 2], ['frames', 2], ['video', 2], ['commands', 0], ['call', 2], ['pipe', 1]])
  if (order === '--version' || order === '-v') {
    if (option !== -1 || rest.length) throw new Error('Argumentos inesperados para --version')
    return { order: 'version', rest, url }
  }
  if (!order || ['help', '-h', '--help'].includes(order)) return { order: 'help', rest, url }
  const limit = limits.get(order)
  if (limit === undefined) throw new Error(`Orden desconocida: ${order}\n\n${help}`)
  if (option !== -1 && order !== 'call' && order !== 'frames' && order !== 'video' && !(order === 'pipe' && !rest.length)) {
    throw new Error('Usa --url con call, frames, video o pipe sin archivo')
  }
  if (rest.length > limit || rest.some(arg => arg.startsWith('--'))) throw new Error(`Argumentos inesperados para ${order}\n\n${help}`)
  return { order, rest, url }
}

const print = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`)

async function write(file: string, document: StageDocument, flag = 'w') {
  const source = `${JSON.stringify(document, null, 2)}\n`
  await writeFile(file, source, { flag })
  return { document, source }
}

async function read(file: string) {
  const source = await readFile(required(file, 'un archivo'), 'utf8')
  return { document: validateDocument(JSON.parse(source)), source }
}

function required(value: string | undefined, what: string) {
  if (!value) throw new Error(`Falta ${what}\n\n${help}`)
  return value
}

async function json(text = '{}') {
  if (text !== '-') return JSON.parse(text)
  let input = ''
  for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk
  return JSON.parse(input)
}

async function call(url: string, name: string, args: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args }) })
    .catch(() => { throw new Error(`No hay un editor en ${url}`) })
  const reply = await response.json().catch(() => null)
  if (!reply || typeof reply !== 'object' || !('error' in reply || 'result' in reply)) throw new Error(`Respuesta de control inválida (HTTP ${response.status})`)
  const { result, error } = reply
  if (error !== undefined) throw new Error(error)
  if (!response.ok) throw new Error(`Error HTTP ${response.status}`)
  return result
}

async function frames(url: string, directory: string, options: unknown, video?: Awaited<ReturnType<typeof import('./video.ts').videoOutput>>) {
  const endpoint = new URL(url)
  endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/frames'
  const response = await fetch(endpoint, {
    method: 'POST', signal: video?.signal, body: JSON.stringify(options),
    headers: { 'content-type': 'application/json', ...(video?.audio && { 'x-stage-audio': 'pcm' }) },
  }).catch(() => { video?.signal.throwIfAborted(); throw new Error(`No hay un editor en ${url}`) })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error ?? `No se pudo abrir la captura (HTTP ${response.status})`)
  }
  if (!response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson')) {
    throw new Error('Respuesta de captura inválida')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let count = 0
  let total = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) throw new Error('El editor cerró la captura antes de terminar')
      buffer += decoder.decode(value, { stream: true })
      let newline: number
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const row = JSON.parse(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
        if (row.type === 'error') throw new Error(`Fotograma ${row.index}: ${row.error}`)
        if (row.type === 'sequence' && !total && Number.isInteger(row.count) && row.count > 0 && row.count <= 16_384) {
          if (video) video.begin(row.fps, row.audio)
          else await mkdir(directory).catch(error => {
            if (error.code === 'EEXIST') throw new Error(`Ya existe ${directory}. Elige un directorio nuevo para conservar su contenido`)
            throw error
          })
          total = row.count
        } else if (row.type === 'audio' && total && video && typeof row.pcm === 'string') {
          await video.pcm(row.pcm)
        } else if (row.type === 'frame' && total > count && row.index === count && typeof row.image === 'string') {
          const name = `frame-${String(count).padStart(6, '0')}.png`
          const png = Buffer.from(row.image, 'base64')
          if (video) await video.frame(png)
          else await writeFile(join(directory, name), png, { flag: 'wx' })
          count++
          if (process.stderr.isTTY) process.stderr.write(`\r${count}/${total} fotogramas`)
        } else if (row.type === 'complete' && total > 0 && row.count === count && count === total) {
          print({ ...(video ? await video.finish() : { directory }), frames: count })
          return
        } else throw new Error('Secuencia de captura inválida')
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    if (process.stderr.isTTY && count) process.stderr.write('\n')
  }
}

function edit(document: StageDocument, name: string, args: any = {}) {
  if (!Object.hasOwn(commands, name)) throw new Error(`No existe el comando "${name}"`)
  checkArgs(args, commands[name]!.input)
  return editDocument(document, name, args)
}

async function pipe(url: string, file?: string) {
  let snapshot = file === undefined ? undefined : await read(file)
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue
    let id: unknown = null
    try {
      const request = JSON.parse(line)
      id = request?.id ?? null
      if (typeof request?.name !== 'string' || !request.name) throw new Error('Falta el nombre del comando')
      if (!snapshot) print({ id, result: (await call(url, request.name, request.args)) ?? null })
      else if (request.name === 'get_document') {
        checkArgs(request.args === undefined ? {} : request.args, commands.get_document!.input)
        snapshot = await read(file!)
        print({ id, result: snapshot.document })
      } else if (request.name === 'get_controls') {
        const args = request.args ?? {}
        checkArgs(args, commands.get_controls!.input)
        snapshot = await read(file!)
        print({ id, result: layerControls(snapshot.document, args) })
      } else {
        const next = edit(snapshot.document, request.name, request.args)
        // Compare content, not mtime: a replacement may have the same size and timestamp.
        const current = await readFile(file!, 'utf8').catch(error => {
          if (error.code !== 'ENOENT') throw error
        })
        if (current !== snapshot.source) throw new Error('Conflicto: el archivo cambió o se eliminó. Usa get_document para recargarlo antes de editar.')
        snapshot = await write(file!, next)
        print({ id, result: { ok: true } })
      }
    } catch (error) {
      print({ id, error: (error as Error).message })
    }
  }
}

try {
  const { order, rest, url } = parseArgs(process.argv.slice(2))
  if (order === 'version') console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version)
  else if (order === 'new') {
    const file = required(rest[0], 'un archivo')
    // `wx` fails instead of truncating, so an existing project is never replaced.
    await write(file, emptyDocument(), 'wx').catch(error => {
      throw error.code === 'EEXIST' ? new Error(`Ya existe ${file}. Elige otro archivo para conservarlo`) : error
    })
  }
  else if (order === 'validate') print({ ok: true, scenes: (await read(rest[0]!)).document.scenes.length })
  else if (order === 'edit') {
    const args = await json(rest[2])
    await write(rest[0]!, edit((await read(rest[0]!)).document, required(rest[1], 'un comando'), args))
    print({ ok: true })
  } else if (order === 'build') {
    const input = required(rest[0], 'un archivo')
    const output = required(rest[1], 'la salida')
    // A different spelling, symlink or hard link can still point at the project itself.
    const source = await stat(input)
    const target = await stat(output).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (target && target.dev === source.dev && target.ino === source.ino) {
      throw new Error('Elige otro archivo de salida para conservar el proyecto')
    }
    const [{ createNodeCompiler }, { exportHtml }] = await Promise.all([import('./compiler/node.ts'), import('./export.ts')])
    // The linker reads only modules actually imported by a component.
    const modules = {
      get animejs() { return readFileSync(new URL('../dist/anime.mjs', import.meta.url), 'utf8') },
    }
    const compiler = await createNodeCompiler()
    const bundle = await compiler.compile((await read(input)).document, { modules })
    const html = exportHtml(bundle, { keyboard: true })
    await writeFile(output, html)
    print({ ok: true, file: output, bytes: Buffer.byteLength(html) })
  } else if (order === 'frames') await frames(url, required(rest[0], 'un directorio de salida'), await json(rest[1]))
  else if (order === 'video') {
    const file = required(rest[0], 'un archivo de salida')
    const { videoOutput } = await import('./video.ts')
    const video = await videoOutput(file, await json(rest[1]))
    try { await frames(url, file, video.range, video) }
    finally { await video.close() }
  } else if (order === 'commands') print(Object.entries(commands).map(([name, { description, input, edit }]) => ({ name, description, input, file: !!edit })))
  else if (order === 'call') print((await call(url, required(rest[0], 'un comando'), await json(rest[1]))) ?? null)
  else if (order === 'pipe') await pipe(url, rest[0])
  else console.log(help)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}

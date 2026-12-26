#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { checkArgs, commands, editDocument, emptyDocument } from './control/commands.ts'
import { validateDocument, type StageDocument } from './index.ts'

const help = `stage-engine <orden>

  new <archivo.json>                       Crea un documento vacío
  validate <archivo.json>                  Comprueba un documento
  edit <archivo.json> <comando> [json]     Aplica un comando al archivo
  build <archivo.json> <salida.html>       Compila un HTML que funciona sin conexión
  commands                                 Lista los comandos y sus argumentos en JSON
  call <comando> [json] [--url <url>]      Ejecuta un comando en el editor abierto
  pipe [--url <url>]                       Lee { "id", "name", "args" } por línea y responde { "id", "result" } o { "id", "error" }
  pipe <archivo.json>                      Lo mismo, pero edita el archivo sin abrir el editor

Usa - como json para leerlo de la entrada estándar. La url es http://localhost:4180/control si se omite.`

const argv = process.argv.slice(2)
const option = argv.indexOf('--url')
const [url = 'http://localhost:4180/control'] = option < 0 ? [] : argv.splice(option, 2).slice(1)
const [order, ...rest] = argv
const print = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`)
const write = (file: string, document: StageDocument) => writeFile(file, `${JSON.stringify(document, null, 2)}\n`)
const read = async (file: string) => validateDocument(JSON.parse(await readFile(required(file, 'un archivo'), 'utf8')))

function required(value: string | undefined, what: string) {
  if (!value) throw new Error(`Falta ${what}\n\n${help}`)
  return value
}

async function json(text = '{}') {
  if (text !== '-') return JSON.parse(text)
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  return JSON.parse(input)
}

async function call(name: string, args: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args }) })
    .catch(() => { throw new Error(`No hay un editor en ${url}`) })
  const reply = await response.json().catch(() => null)
  if (!reply || typeof reply !== 'object' || !('error' in reply || 'result' in reply)) throw new Error(`Respuesta de control inválida (HTTP ${response.status})`)
  const { result, error } = reply
  if (error !== undefined) throw new Error(error)
  if (!response.ok) throw new Error(`Error HTTP ${response.status}`)
  return result
}

function edit(document: StageDocument, name: string, args: any = {}) {
  if (!Object.hasOwn(commands, name)) throw new Error(`No existe el comando "${name}"`)
  checkArgs(args, commands[name]!.input)
  return editDocument(document, name, args)
}

async function pipe(file?: string) {
  let document = file === undefined ? undefined : await read(file)
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue
    let id: unknown = null
    try {
      const request = JSON.parse(line)
      id = request.id ?? null
      if (!document) print({ id, result: (await call(request.name, request.args)) ?? null })
      else if (request.name === 'get_document') print({ id, result: document })
      else {
        const next = edit(document, request.name, request.args)
        await write(file!, next)
        document = next
        print({ id, result: { ok: true } })
      }
    } catch (error) {
      print({ id, error: (error as Error).message })
    }
  }
}

try {
  if (order === 'new') await write(required(rest[0], 'un archivo'), emptyDocument())
  else if (order === 'validate') print({ ok: true, scenes: (await read(rest[0]!)).scenes.length })
  else if (order === 'edit') {
    await write(rest[0]!, edit(await read(rest[0]!), required(rest[1], 'un comando'), await json(rest[2])))
    print({ ok: true })
  } else if (order === 'build') {
    const output = required(rest[1], 'la salida')
    const [{ createNodeCompiler }, { exportHtml }] = await Promise.all([import('./compiler/node.ts'), import('./export.ts')])
    const html = exportHtml(await (await createNodeCompiler()).compile(await read(rest[0]!)), { keyboard: true })
    await writeFile(output, html)
    print({ ok: true, file: output, bytes: Buffer.byteLength(html) })
  } else if (order === 'commands') print(Object.entries(commands).map(([name, { description, input, edit }]) => ({ name, description, input, file: !!edit })))
  else if (order === 'call') print((await call(required(rest[0], 'un comando'), await json(rest[1]))) ?? null)
  else if (order === 'pipe') await pipe(rest[0])
  else console.log(help)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}

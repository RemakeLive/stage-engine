import type { Browser, Page } from '@playwright/test'
import { once } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'
import type { CaptureRequest } from '../src/capture.ts'
import { checkArgs, commands } from '../src/commands.ts'
import { mcp, type Call } from './mcp.ts'
import { frameSequence } from './frames.ts'

interface Pending {
  page: ServerResponse
  resolve(result: any): void
  reject(error: Error): void
}

type CapturePage = typeof globalThis & {
  renderStage(request: unknown): Promise<string[]>
  stageSeek(time: number): Promise<string[]>
  stageFailures(): Promise<string[]>
  stageAudio(start: number, samples: number): string | undefined
}

async function readJson(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 32 * 1024 * 1024) throw new Error('Too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

async function waitForPaint(page: Page) {
  const frame = page.frameLocator('iframe')
  const busy = frame.locator('[aria-busy=true]')
  const idle = async () => {
    try {
      await busy.first().waitFor({ state: 'detached', timeout: 20_000 })
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error
      const layers = await busy.evaluateAll(elements => elements.flatMap(element => {
        const root = element.getRootNode()
        const layer = (root instanceof ShadowRoot ? root.host : element).closest<HTMLElement>('[data-layer]')
        const scene = layer?.closest<HTMLElement>('[data-scene]')
        return layer && scene ? [`${scene.dataset.scene}/${layer.dataset.layer}`] : []
      }))
      const names = [...new Set(layers)].join(', ')
      throw new Error(names ? `El fotograma aún espera a ${names}` : 'El fotograma aún tiene contenido cargando')
    }
  }
  await idle()
  await frame.locator('body').evaluate(async () => {
    const roots: (Document | ShadowRoot)[] = [document]
    const images: HTMLImageElement[] = []
    for (const root of roots) {
      for (const element of root.querySelectorAll('*')) {
        if (element.shadowRoot) roots.push(element.shadowRoot)
        if (element instanceof HTMLImageElement && element.currentSrc) images.push(element)
      }
    }
    let timer: ReturnType<typeof setTimeout>
    try {
      await Promise.race([
        Promise.all([document.fonts.ready, ...images.map(image => image.decode().catch(() => {}))]),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('El fotograma aún espera fuentes o imágenes')), 20_000) }),
      ])
    } finally { clearTimeout(timer!) }
  })
  await idle()
  await frame.locator('body').evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}

async function prepareCapture(page: Page, origin: string, request: CaptureRequest): Promise<string[]> {
  await page.goto(`${origin}/capture.html`)
  await page.waitForFunction('typeof globalThis.renderStage === "function"')
  return page.evaluate(value => (globalThis as CapturePage).renderStage(value), request as unknown)
}

/**
 * Serves the commands of the open page as plain JSON: `GET /control` lists them and `POST /control` runs one,
 * `{ name, args }`, or an array of them in order. `/mcp` offers the same through the Model Context Protocol.
 */
export function controlServer(): Plugin {
  const pages: ServerResponse[] = []
  const pending = new Map<number, Pending>()
  let count = 0
  let browser: Promise<Browser> | undefined
  const openPage = (width: number, height: number) => {
    browser ??= import('@playwright/test').then(({ chromium }) => chromium.launch())
    return browser.catch(error => {
      browser = undefined
      throw new Error(`Para capturar hace falta Chromium: npx playwright install chromium (${error.message.split('\n')[0]})`)
    }).then(instance => instance.newPage({ viewport: { width, height } }))
  }

  function ask(name: string, args: unknown = {}): Promise<any> {
    const page = pages.at(-1)
    if (!page) return Promise.reject(new Error('Abre la demo en un navegador y vuelve a intentarlo'))
    const id = ++count
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(() => reject(new Error('La demo no respondió en 30 segundos'))), 30_000)
      const finish = (action: () => void) => {
        clearTimeout(timer)
        pending.delete(id)
        action()
      }
      pending.set(id, { page, resolve: result => finish(() => resolve(result)), reject: error => finish(() => reject(error)) })
      page.write(`data: ${JSON.stringify({ id, name, args })}\n\n`)
    })
  }

  async function capture(args: any = {}, origin: string) {
    const { bundle, position, samples } = await ask('snapshot') as CaptureRequest & { samples: Record<string, any> }
    if (args.scene !== undefined) {
      const { document } = bundle
      if (!document.scenes.some(scene => scene.id === args.scene)) throw new Error(`No existe la escena "${args.scene}"`)
      const target = { scene: args.scene, time: args.time ?? 0, data: args.data ?? samples[args.scene] }
      Object.assign(position, document.sequence?.scenes.includes(args.scene)
        ? { current: { ...target, step: args.step ?? 0 }, open: [] } : { open: [target] })
    } else if (args.time !== undefined || args.step !== undefined || args.data !== undefined) throw new Error('time, step y data necesitan scene')
    const { width, height } = bundle.document
    const target = Math.min(args.width ?? 960, 1920)
    const page = await openPage(target, Math.max(1, Math.round((target * height) / width)))
    try {
      const failures = await prepareCapture(page, origin, { bundle, position })
      await waitForPaint(page)
      failures.push(...await page.evaluate(() => (globalThis as CapturePage).stageFailures()))
      const image = await page.screenshot()
      return { image: image.toString('base64'), mimeType: 'image/png', position, failures }
    } finally {
      await page.close()
    }
  }

  async function captureFrames(request: IncomingMessage, response: ServerResponse) {
    const stop = new AbortController()
    let page: Page | undefined
    let index = 0
    response.once('close', () => {
      stop.abort()
      void page?.close().catch(() => {})
    })
    const send = async (row: object) => {
      stop.signal.throwIfAborted()
      if (!response.write(JSON.stringify(row) + '\n')) await once(response, 'drain', { signal: stop.signal })
    }
    try {
      const args = await readJson(request)
      const { bundle } = await ask('snapshot') as CaptureRequest
      stop.signal.throwIfAborted()
      const { timeAt, ...plan } = frameSequence(bundle.document, args)
      const audio = request.headers['x-stage-audio'] === 'pcm'
      page = await openPage(plan.width, plan.height)
      stop.signal.throwIfAborted()
      const initial = await prepareCapture(page, `http://localhost:${request.socket.localPort}`, {
        bundle, position: { current: null, open: [] }, clockAutomatic: true, audio,
      })
      if (initial.length) throw new Error(initial.join('\n'))
      response.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
      await send({ type: 'sequence', ...plan, ...(audio && { audio: 'pcm' }) })
      if (audio) {
        const total = Math.ceil((plan.end - plan.start) * 48)
        for (let offset = 0; offset < total; offset += 48000) {
          stop.signal.throwIfAborted()
          const pcm = await page.evaluate(({ start, samples }) => (globalThis as CapturePage).stageAudio(start, samples),
            { start: plan.start + offset / 48, samples: Math.min(48000, total - offset) })
          if (!pcm) break
          await send({ type: 'audio', pcm })
        }
      }
      for (; index < plan.count; index++) {
        stop.signal.throwIfAborted()
        const time = timeAt(index)
        const failures = await page.evaluate(at => (globalThis as CapturePage).stageSeek(at), time)
        if (failures.length) throw new Error(failures.join('\n'))
        await waitForPaint(page)
        const lateFailures = await page.evaluate(() => (globalThis as CapturePage).stageFailures())
        if (lateFailures.length) throw new Error(lateFailures.join('\n'))
        const image = await page.screenshot({ omitBackground: true })
        await send({ type: 'frame', index, time, image: image.toString('base64') })
      }
      await send({ type: 'complete', count: index })
      response.end()
    } catch (failure) {
      if (stop.signal.aborted || response.destroyed) return
      const error = (failure as Error).message
      if (!response.headersSent) response.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error }))
      else response.end(JSON.stringify({ type: 'error', index, error }) + '\n')
    } finally {
      await page?.close().catch(() => {})
      page = undefined
    }
  }

  /** The only entrance to the page: every transport ends here. */
  const call: Call = async (name, args = {}, origin) => {
    if (typeof name !== 'string' || !Object.hasOwn(commands, name)) throw new Error(`No existe el comando "${name}"`)
    checkArgs(args, commands[name]!.input)
    return name === 'capture' ? capture(args, origin) : ask(name, args)
  }

  async function direct(request: IncomingMessage, response: ServerResponse, refuse: (status: number) => unknown) {
    const reply = (status: number, value: unknown) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (request.method === 'GET') return reply(200, Object.entries(commands).map(([name, { description, input, readOnly }]) => ({ name, description, input, readOnly: readOnly ?? false })))
    // This type of content also keeps out the forms of other websites.
    if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) return refuse(405)
    let body
    try { body = await readJson(request) } catch { return reply(400, { error: 'Se esperaba JSON válido de hasta 32 MB' }) }
    const origin = `http://localhost:${request.socket.localPort}`
    const results: Array<{ result: unknown } | { error: string }> = []
    for (const item of Array.isArray(body) ? body : [body]) {
      try {
        results.push({ result: (await call(item?.name, item?.args, origin)) ?? null })
      } catch (error) {
        results.push({ error: (error as Error).message })
        break
      }
    }
    reply(results.some(row => 'error' in row) ? 400 : 200, Array.isArray(body) ? results : results[0])
  }

  function install(middlewares: Connect.Server) {
    middlewares.use(async (request, response, next) => {
      const { pathname } = new URL(request.url ?? '/', 'http://localhost')
      if (pathname !== '/mcp' && pathname !== '/control' && !pathname.startsWith('/control/')) return next()
      const refuse = (status: number) => response.writeHead(status).end()
      const { origin, 'sec-fetch-site': site } = request.headers
      // Another website must not control the demo through the browser of the user. A proxy can change the host, but not this header.
      if (site ? site !== 'same-origin' && site !== 'none' : origin) return refuse(403)
      try {
        if (pathname === '/mcp') {
          if (request.method !== 'POST') return refuse(405)
          return await mcp(request, response, (name, args) => call(name, args, `http://localhost:${request.socket.localPort}`))
        }
        if (pathname === '/control') return await direct(request, response, refuse)
        if (pathname === '/control/frames' && request.method === 'POST' && request.headers['content-type']?.startsWith('application/json')) {
          return await captureFrames(request, response)
        }
        if (pathname === '/control/events' && request.method === 'GET') {
          response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
          response.write('event: ready\ndata: {}\n\n')
          pages.push(response)
          const beat = setInterval(() => response.write(':\n\n'), 20_000)
          response.on('close', () => {
            clearInterval(beat)
            pages.splice(pages.indexOf(response), 1)
            // Never replay edits in a different tab: the closed one may have applied them.
            for (const task of pending.values()) {
              if (task.page === response) task.reject(new Error('El editor se desconectó antes de responder'))
            }
          })
          return
        }
        if (pathname === '/control/results' && request.method === 'POST' && request.headers['content-type'] === 'application/json') {
          const { id, result, error } = await readJson(request)
          if (error === undefined) pending.get(id)?.resolve(result)
          else pending.get(id)?.reject(new Error(error))
          return refuse(204)
        }
        refuse(404)
      } catch (error) {
        if (!response.headersSent) response.writeHead(500).end((error as Error).message)
      }
    })
  }

  return {
    name: 'stage-control',
    configureServer: server => { install(server.middlewares) },
    configurePreviewServer: server => { install(server.middlewares) },
  }
}

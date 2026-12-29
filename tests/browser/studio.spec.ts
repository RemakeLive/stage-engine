import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect, test, type Page } from '@playwright/test'
import { execFile as execute } from 'node:child_process'
import { promisify } from 'node:util'

const execFile = promisify(execute)

const stage = (page: Page) => page.frameLocator('.stage iframe')

async function open(page: Page, name = 'animation') {
  await page.goto(`/#${name}`)
  await page.getByRole('tab', { name: 'Control' }).click()
  await expect(page.getByText('Control externo activo')).toBeVisible({ timeout: 30_000 })
}

async function connect(baseURL: string) {
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL)))
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args }) as { content: any[]; isError?: boolean }
    if (isError) throw new Error(content[0].text)
    return content
  }
  return { client, call, json: async (name: string, args?: Record<string, unknown>) => JSON.parse((await call(name, args))[0].text) }
}

test('a program creates, edits, controls and sees a scene through MCP', async ({ page, baseURL }) => {
  await open(page)
  const { client, call, json } = await connect(baseURL!)
  expect((await client.listTools()).tools.map(tool => tool.name)).toEqual(expect.arrayContaining(['set_component', 'add_motion', 'seek', 'capture']))

  await call('new_document', { name: 'Prueba', width: 1280, height: 720, background: '#102030' })
  await call('set_component', { id: 'title', source: '<script setup>defineProps(["text"])</script><template><h1 data-motion="t" class="text-white">{{ text }}</h1></template>' })
  await call('add_scene', { scene: { id: 'alert', start: { signal: 'sale' }, duration: 4000 } })
  await call('add_layer', { scene: 'alert', layer: { id: 'title', component: 'title', props: { text: { $from: 'who', default: '?' } } } })
  await call('add_motion', { scene: 'alert', layer: 'title', preset: { kind: 'enter', effect: 'fade', options: { duration: 1000, ease: 'linear' } } })
  expect(await json('send_signal', { name: 'sale', data: { who: 'Ana' } })).toMatchObject({ matched: ['alert'], state: { scene: 'alert' }, failures: [] })
  await expect(stage(page).locator('h1')).toHaveText('Ana')
  await call('pause')
  await call('seek', { scene: 'alert', time: 500 })
  await expect(stage(page).locator('.stage-root')).toHaveCSS('opacity', '0.5')

  // An edit keeps the scene, its data and its time.
  await call('update_motion', { scene: 'alert', layer: 'title', index: 0, changes: { duration: 2000 } })
  await expect(stage(page).locator('.stage-root')).toHaveCSS('opacity', '0.25')
  await expect(stage(page).locator('h1')).toHaveText('Ana')
  await call('undo')
  await expect(stage(page).locator('.stage-root')).toHaveCSS('opacity', '0.5')

  const [image, info] = await call('capture', { scene: 'alert', time: 3000, width: 640 })
  expect(image).toMatchObject({ type: 'image', mimeType: 'image/png' })
  expect(Buffer.from(image.data, 'base64').readUInt32BE(16)).toBe(640)
  expect(JSON.parse(info.text)).toMatchObject({ failures: [], position: { open: [{ scene: 'alert', time: 3000, data: { who: 'Ana' } }] } })
  expect((await json('get_state')).state.time).toBe(500)

  await expect(call('set_component', { id: 'title', source: '<template><b></template>' })).rejects.toThrow('title')
  await expect(call('seek', { time: 'x' })).rejects.toThrow('argumentos.time')
  expect((await json('get_component', { id: 'title' })).source).toContain('defineProps')
  await client.close()
})

test('any program controls the editor with plain JSON or the command line', async ({ page, request, baseURL }) => {
  await open(page, 'overlay')
  const list = await (await request.get('/control')).json()
  expect(list.map((row: { name: string }) => row.name)).toEqual(expect.arrayContaining(['add_block', 'seek', 'capture']))
  const run = async (data: unknown) => (await request.post('/control', { data: data as object })).json()
  expect(await run({ name: 'update_document', args: { changes: { name: 'Desde JSON' } } })).toMatchObject({ result: { ok: true } })
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Desde JSON')
  expect(await run([{ name: 'pause' }, { name: 'nope' }, { name: 'play' }])).toMatchObject([{ result: { ok: true } }, { error: expect.stringContaining('nope') }])

  const child = execFile(process.execPath, ['src/cli.ts', 'pipe', '--url', `${baseURL}/control`])
  child.child.stdin!.end('{"id":7,"name":"get_document"}\n{"id":8,"name":"undo"}\n')
  const lines = (await child).stdout.trim().split('\n').map(line => JSON.parse(line))
  expect(lines).toMatchObject([{ id: 7, result: { name: 'Desde JSON' } }, { id: 8, result: { ok: true } }])
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Tribuna Sur')
})

test('other websites cannot use the bridge', async ({ request }) => {
  const data = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
  const accept = 'application/json, text/event-stream'
  expect((await request.post('/mcp', { data, headers: { accept, origin: 'https://example.com' } })).status()).toBe(403)
  expect((await request.post('/mcp', { data, headers: { accept, host: 'example.com' } })).status()).toBe(403)
  expect((await request.post('/control/results', { data: '{}', headers: { 'content-type': 'text/plain' } })).status()).toBe(404)
})

test('layers and motions are edited by hand and can be undone', async ({ page }) => {
  await open(page, 'overlay')
  await page.getByRole('tab', { name: 'Diseño' }).click()
  const outline = page.getByLabel('Contenido', { exact: true })
  const alert = outline.getByRole('button', { name: 'alert', exact: true })
  await alert.click()
  await expect(page.getByRole('button', { name: 'Reproducir' })).toBeVisible()
  await expect(stage(page).locator('h2')).toHaveText('Valeria Quispe')
  await alert.last().click()
  const x = page.getByLabel('X', { exact: true })
  await expect(x).toHaveValue('80')

  const layer = stage(page).locator('[data-layer=alert]')
  const box = (await page.getByLabel('Mover la capa').boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y - 60, { steps: 4 })
  // The layer follows the pointer before the document changes.
  await expect(layer).not.toHaveCSS('left', '80px')
  await expect(x).toHaveValue('80')
  await page.mouse.up()
  await expect(x).not.toHaveValue('80')
  await expect(layer).toHaveCSS('left', `${await x.inputValue()}px`)
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(x).toHaveValue('80')

  const handle = (await page.getByLabel('Girar la capa').boundingBox())!
  await page.mouse.move(handle.x + 5, handle.y + 5)
  await page.mouse.down()
  await page.mouse.move(handle.x - 10, handle.y + 5, { steps: 4 })
  await page.mouse.up()
  const rotation = page.getByLabel('Rotación').last()
  await expect.poll(async () => Number(await rotation.inputValue())).toBeGreaterThan(3)
  expect(Number(await rotation.inputValue())).toBeLessThan(45)
  await page.getByRole('button', { name: 'Deshacer' }).click()

  await page.getByRole('tab', { name: 'Movimiento' }).click()
  // Dragging over a named child can select it. The full-layer preset has no stagger.
  await page.getByRole('combobox', { name: 'Elemento', exact: true }).selectOption('root')
  await page.getByRole('button', { name: 'Añadir Giro' }).click()
  await page.getByLabel('Duración').fill('1500')
  await page.getByLabel('Duración').press('Enter')
  await expect(page.locator('.motion.selected')).toHaveAttribute('style', /width: 30%/)
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click()
  await expect(page.locator('.motion')).toHaveCount(5)

  const bar = (await page.locator('[data-bar=alert] .edge.end').boundingBox())!
  await page.mouse.move(bar.x + 2, bar.y + 5)
  await page.mouse.down()
  await page.mouse.move(bar.x - 150, bar.y + 5, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByText('Tiempo y componente').click()
  await expect(page.getByLabel('Desaparece')).not.toHaveValue('')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a locked layer stays in place and an alert returns to its editing view', async ({ page }) => {
  await open(page, 'overlay')
  const outline = page.getByLabel('Contenido', { exact: true })
  await outline.getByRole('button', { name: 'stinger', exact: true }).click()
  await page.getByRole('button', { name: 'Desde el principio' }).click()
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reproducir' })).toBeVisible({ timeout: 8000 })
  await expect(stage(page).locator('h1')).toHaveText('GOL')

  await outline.getByRole('button', { name: 'alert', exact: true }).click()
  await outline.getByRole('button', { name: 'Bloquear alert' }).click()
  await outline.getByRole('button', { name: 'alert', exact: true }).last().click()
  const box = (await page.getByLabel('Mover la capa').boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y - 60, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('80')
})

test('blocks build a new document, which survives a reload', async ({ page }) => {
  await open(page, 'presentation')
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.getByRole('button', { name: 'Documento nuevo' }).click()
  await page.getByRole('button', { name: 'Añadir Fondo' }).click()
  await page.getByRole('button', { name: 'Añadir Titular' }).click()
  await expect(stage(page).locator('h1')).toHaveText('Todo empiezaesta noche')
  const outline = page.getByLabel('Contenido', { exact: true })
  await page.getByRole('tab', { name: 'Capas' }).click()
  await outline.getByRole('button', { name: 'main', exact: true }).click()
  await outline.getByRole('button', { name: 'headline', exact: true }).click()
  await page.getByRole('tab', { name: 'Diseño' }).click()
  const lines = page.getByLabel('Líneas')
  // Preview reloads after adding blocks can remount the inspector between checks.
  await expect(async () => {
    const field = await lines.boundingBox()
    const side = await page.locator('.side').boundingBox()
    expect(field).not.toBeNull()
    expect(side).not.toBeNull()
    expect(field!.x).toBeGreaterThan(side!.x)
  }).toPass()
  // The rendered heading can appear one frame before the edit is committed.
  await expect(page.getByText('Guardado en este navegador')).toBeVisible({ timeout: 30_000 })
  await lines.fill('["Hola"]')
  await expect(lines).toHaveValue('["Hola"]')
  await lines.press('Tab')
  await expect(stage(page).locator('h1')).toHaveText('Hola', { timeout: 30_000 })
  await page.getByRole('tab', { name: 'Biblioteca' }).click()
  await page.getByRole('button', { name: 'Añadir Regalo' }).click()
  await expect(stage(page).locator('b[data-motion=count]')).toHaveText('×12')
  expect(await stage(page).locator('body').evaluate(() => document.fonts.check('900 40px Archivo'))).toBe(true)
  await expect(page.getByText('Guardado en este navegador')).toBeVisible()
  await page.reload()
  await page.getByRole('tab', { name: 'Capas' }).click()
  await expect(page.getByLabel('Contenido', { exact: true }).getByRole('button', { name: 'gift', exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('complete JSON keeps embedded fonts and malformed requests return structured errors', async ({ page, request }) => {
  await open(page, 'overlay')
  const reply = await request.post('/control', { data: { name: 'get_document', args: { sources: true } } })
  expect((await reply.json()).result.styles).toContain('data:')
  for (const data of ['{', 'null', '{"name":"pause","args":null}']) {
    const bad = await request.post('/control', { data, headers: { 'content-type': 'application/json' } })
    expect(bad.status()).toBe(400)
    expect(await bad.json()).toMatchObject({ error: expect.any(String) })
  }
})

test('recover from unreadable storage, search blocks and keep playback when expanding', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stage-engine:document', '{'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Biblioteca' }).click()
  const search = page.getByLabel('Buscar bloques')
  await search.fill('inexistente')
  await expect(page.locator('.library .cards button')).toHaveCount(0)
  await search.fill('score')
  await expect(page.locator('.library .cards button')).toHaveCount(1)
  await page.getByLabel('Ocultar panel inferior').click()
  await expect(page.locator('.timeline')).toBeHidden()
  await page.getByLabel('Mostrar panel inferior').click()
  await page.getByLabel('Ampliar el lienzo').click()
  await expect(page.getByLabel('Restaurar el lienzo')).toBeVisible()
  await expect(page.locator('.transport')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.timeline')).toBeVisible()
})

import { expect, test } from '@playwright/test'

test('MCP and JSON reject private commands and malformed arguments before contacting the page', async ({ request }) => {
  for (const [name, args, message] of [['snapshot', {}, 'No existe el comando'], ['seek', { time: 'bad' }, 'argumentos.time']] as const) {
    const direct = await request.post('/control', { data: { name, args } })
    expect(direct.status()).toBe(400)
    const { error } = await direct.json()
    expect(error).toContain(message)
    const rpc = await request.post('/mcp', {
      headers: { accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    })
    expect((await rpc.json()).result).toMatchObject({ isError: true, content: [{ text: error }] })
  }
})

// Hold commands in flight without relying on the timing of a browser tab closing.
async function editor(baseURL: string) {
  const events = await fetch(new URL('/control/events', baseURL))
  const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  async function next() {
    while (!buffer.includes('\n\n')) {
      const { value, done } = await reader.read()
      if (done) throw new Error('Editor disconnected')
      buffer += value
    }
    const end = buffer.indexOf('\n\n')
    const message = buffer.slice(0, end)
    buffer = buffer.slice(end + 2)
    return JSON.parse(message.split('data: ')[1]!)
  }
  await next() // ready
  return { next, close: () => reader.cancel() }
}

test('disconnecting an editor fails pending edits without replaying them in another tab', async ({ request, baseURL }) => {
  const first = await editor(baseURL!)
  const last = await editor(baseURL!)
  try {
    const action = request.post('/control', { data: { name: 'pause' }, timeout: 5000 })
    expect(await last.next()).toMatchObject({ name: 'pause' })
    await last.close()
    expect(await (await action).json()).toMatchObject({ error: expect.stringContaining('desconectó') })

    const state = request.post('/control', { data: { name: 'get_state' } })
    const { id, name } = await first.next()
    expect(name).toBe('get_state')
    await request.post('/control/results', { data: { id, result: { playing: true } } })
    expect(await (await state).json()).toEqual({ result: { playing: true } })
  } finally {
    await Promise.all([first.close(), last.close()])
  }
})

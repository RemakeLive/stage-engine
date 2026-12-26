import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { commands } from '../src/commands.ts'

export type Call = (name: string, args: any, origin: string) => Promise<any>

const instructions = `Controla el editor de Stage Engine que está abierta en el navegador: la persona ve cada cambio al momento.
Un documento tiene componentes Vue, escenas con capas y movimientos por capa. Empieza con get_document. Para crear algo: new_document, set_component, add_layer, add_motion y capture para ver el resultado.
Una animación es una secuencia de escenas con duration; un overlay, escenas con start: { signal }; una presentación, una secuencia sin duration.`

/** Optional adapter: the same commands as `/control`, for the clients that speak MCP. */
export async function mcp(request: IncomingMessage, response: ServerResponse, call: (name: string, args: unknown) => Promise<any>) {
  const server = new Server({ name: 'stage-engine', version: '0.1.0' }, { capabilities: { tools: {} }, instructions })
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: Object.entries(commands).map(([name, { description, input, readOnly }]) => ({
      name, description, inputSchema: input as { type: 'object' }, annotations: { readOnlyHint: readOnly ?? false, openWorldHint: false },
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params: { name, arguments: args = {} } }) => {
    try {
      const result = await call(name, args)
      if (name !== 'capture') return { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }] }
      const { image, mimeType, ...rest } = result
      return { content: [{ type: 'image', data: image, mimeType }, { type: 'text', text: JSON.stringify(rest) }] }
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: (error as Error).message }] }
    }
  })
  // Without sessions: every request is independent and the state lives in the page.
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  response.on('close', () => server.close())
  await server.connect(transport)
  await transport.handleRequest(request, response)
}

import { createCompiler, type CompileOptions } from './index.ts'
import type { CompilerReply } from './client.ts'

const compiler = createCompiler()
compiler.catch(() => {})

self.onmessage = async ({ data }: MessageEvent<{ id: number; document: unknown; options?: CompileOptions }>) => {
  let reply: CompilerReply
  try {
    reply = { id: data.id, bundle: await (await compiler).compile(data.document, data.options) }
  } catch (failure) {
    const error = failure as Error & { component?: string; path?: string }
    reply = { id: data.id, error: { name: error.name, message: error.message, component: error.component, path: error.path } }
  }
  self.postMessage(reply)
}

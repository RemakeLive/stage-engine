import { compileSfc, init as initVize } from '@vizejs/wasm'
import { createBundledWasmCompiler } from '@windrust/wasm'
import { validateDocument } from '../core/validate.ts'
import type { Artifact, StageBundle } from '../core/types.ts'
import { classCandidates } from './classes.ts'
import { linkModule, type LinkedModule } from './link.ts'

export { linkModule, type LinkedModule } from './link.ts'
export { createWorkerCompiler } from './client.ts'

type VizeSource = Parameters<typeof initVize>[0]
type WindRustSource = NonNullable<Parameters<typeof createBundledWasmCompiler>[0]>['moduleSource']

export interface CompilerOptions {
  /** Location or bytes of each binary. In browsers, both are resolved next to their packages. */
  wasm?: { vize?: VizeSource; windrust?: WindRustSource }
}

export interface CompileOptions {
  /** Extra ES modules that components can import, by name. The value is their source. */
  modules?: Record<string, string>
}

export interface StageCompiler {
  /** Validates the document and compiles its components. Unchanged components are reused. */
  compile(document: unknown, options?: CompileOptions): Promise<StageBundle>
}

export class CompileError extends Error {
  readonly component: string
  constructor(component: string, message: string) {
    super(`${component}: ${message}`)
    this.name = 'CompileError'
    this.component = component
  }
}

/** Modules the player always provides. */
export const builtinModules = ['vue', '@remakelive/stage-engine/component']

type WindRust = Awaited<ReturnType<typeof createBundledWasmCompiler>>
interface Compiled {
  key: string
  artifact: Artifact
  imports: string[]
}

function utilities(wind: WindRust, candidates: string[]) {
  const valid = candidates.filter(raw => (JSON.parse(wind.validate(raw)) as { valid: boolean }).valid)
  const content = valid.join(' ')
  const encoder = new TextEncoder()
  let start = 0
  wind.updateSourceWithCandidates('component', content, 'component.html', valid.map(raw => {
    const end = start + encoder.encode(raw).length
    const candidate = { raw, start, end, extractionMode: 'ast' as const }
    start = end + 1
    return candidate
  }))
  const { css, diagnostics } = wind.build()
  const errors = diagnostics.filter(item => item.severity === 'error')
  if (errors.length) throw new Error(errors.map(item => item.message).join('\n'))
  return css
}

export async function createCompiler({ wasm = {} }: CompilerOptions = {}): Promise<StageCompiler> {
  await Promise.all([
    initVize(wasm.vize),
    createBundledWasmCompiler({ moduleSource: wasm.windrust }).then(probe => probe.free()),
  ])
  const cache = new Map<string, Compiled>()
  const linked = new Map<string, { source: string; module: LinkedModule }>()

  function link(name: string, source: string) {
    const known = linked.get(name)
    if (known?.source === source) return known.module
    const module = linkModule(source)
    linked.set(name, { source, module })
    return module
  }

  async function component(id: string, source: string, theme: string | undefined): Promise<Compiled> {
    const key = JSON.stringify([source, theme])
    const known = cache.get(id)
    if (known?.key === key) return known
    try {
      if (!source.trim()) throw new Error('the source is empty')
      // The file name seeds the scoped CSS identifier.
      const result = compileSfc(source, { mode: 'module', filename: `${id}.vue`, scriptExt: 'downcompile' })
      if (result.errors.length) throw new Error(result.errors.join('\n'))
      const { template, script, scriptSetup, styles } = result.descriptor
      const { code, imports } = linkModule(result.script.code)
      const css = result.css ?? ''
      const wind = await createBundledWasmCompiler({ config: theme })
      try {
        const classes = classCandidates(template?.content ?? '', [script?.content, scriptSetup?.content].filter(Boolean).join('\n'))
        const scopeId = styles.some(style => style.scoped) ? /\[(data-v-[\da-f]+)\]/.exec(css)?.[1] : undefined
        const artifact: Artifact = { code, css: `${utilities(wind, classes)}\n${css}` }
        if (scopeId) artifact.scopeId = scopeId
        const compiled = { key, artifact, imports }
        cache.set(id, compiled)
        return compiled
      } finally {
        wind.free()
      }
    } catch (error) {
      throw new CompileError(id, error instanceof Error ? error.message : String(error))
    }
  }

  return {
    async compile(input, { modules = {} } = {}) {
      const { components, theme, ...document } = validateDocument(input)
      const bundle: StageBundle = { version: 1, document, components: {}, modules: {} }
      const include = (owner: string, imports: string[]) => {
        for (const name of imports) {
          if (builtinModules.includes(name) || Object.hasOwn(bundle.modules, name)) continue
          if (!Object.hasOwn(modules, name)) throw new CompileError(owner, `cannot resolve "${name}"; pass its source in "modules"`)
          const module = link(name, modules[name]!)
          bundle.modules[name] = module.code
          include(name, module.imports)
        }
      }
      for (const [id, { source }] of Object.entries(components)) {
        const { artifact, imports } = await component(id, source, theme)
        const controls = components[id]!.controls
        bundle.components[id] = controls ? { ...artifact, controls } : artifact
        include(id, imports)
      }
      return bundle
    },
  }
}

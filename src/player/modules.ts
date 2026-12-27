import * as vue from 'vue'
import type { Component } from 'vue'
import * as component from '../component.ts'
import type { StageBundle } from '../core/types.ts'

type Exports = Record<string, unknown>
type Factory = (load: (name: string) => Exports, exports: Exports) => void

/** Drops source-map directives that break DevTools inside opaque `srcdoc` frames. */
export function sanitizeModuleCode(code: string) {
  return code.replace(/\/\/[#@]\s*sourceMappingURL\s*=\s*[^\n]*/g, '').trimEnd()
}

/** Evaluates through a script element, which works with a CSP that has no `unsafe-eval`. */
function evaluate(code: string, label: string, nonce?: string): Factory {
  const slot = `__stage_${crypto.getRandomValues(new Uint32Array(2)).join('_')}`
  const scope = globalThis as unknown as Record<string, Factory | undefined>
  const script = document.createElement('script')
  if (nonce) script.nonce = nonce
  // sourceURL gives DevTools a stable identity; without it Firefox tries to resolve
  // source maps against a null script URL inside about:srcdoc and logs URL errors.
  script.textContent = `globalThis.${slot} = ${sanitizeModuleCode(code)}\n//# sourceURL=stage-engine/${label}.js`
  document.head.append(script)
  script.remove()
  const factory = scope[slot]
  delete scope[slot]
  if (!factory) throw new Error('The browser rejected the compiled code. Check the CSP of the page.')
  return factory
}

/** Resolves compiled components and the modules they import. */
export function createModules(bundle: StageBundle, nonce?: string) {
  const loaded = new Map<string, Exports>([['vue', vue], ['@remakelive/stage-engine/component', component]])
  const components = new Map<string, Component>()

  function run(code: string, label: string) {
    const exports: Exports = {}
    evaluate(code, label, nonce)(load, exports)
    return exports
  }

  function load(name: string): Exports {
    const known = loaded.get(name)
    if (known) return known
    const code = Object.hasOwn(bundle.modules, name) && bundle.modules[name]
    if (!code) throw new Error(`The bundle does not contain "${name}"`)
    const exports: Exports = {}
    // Registered before running, so that circular imports resolve.
    loaded.set(name, exports)
    evaluate(code, `module/${name}`, nonce)(load, exports)
    return exports
  }

  return (id: string): Component => {
    const known = components.get(id)
    if (known) return known
    const { code, scopeId } = bundle.components[id]!
    const exports = run(code, `component/${id}`)
    // A component without a script only exports its render function.
    const result = (exports.default ?? { render: exports.render }) as Component & { __scopeId?: string }
    if (scopeId) result.__scopeId = scopeId
    components.set(id, result)
    return result
  }
}

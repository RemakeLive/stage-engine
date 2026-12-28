import * as vue from 'vue'
import type { Component } from 'vue'
import * as component from '../component.ts'
import { sourceMapReplacement } from '../core/source-map.ts'
import type { StageBundle } from '../core/types.ts'

type Exports = Record<string, unknown>
type Factory = (load: (name: string) => Exports, exports: Exports) => void

const regexKeywords = new Set(['return', 'throw', 'case', 'delete', 'void', 'typeof', 'new', 'in', 'of', 'instanceof', 'yield', 'await', 'else', 'do'])
const statementHeads = new Set(['if', 'while', 'for', 'with'])

/** Drops source-map comments, preserving literals, for bundles compiled before the compiler removed them. */
export function sanitizeModuleCode(code: string) {
  if (!code.includes('sourceMappingURL')) return code
  let output = ''
  let copied = 0
  let previous = ''
  // A statement can begin with a regex after a control header, even with nested calls.
  const controlParens: boolean[] = []
  // Brace depth of each open template expression.
  const templates: number[] = []
  let inTemplate = false
  for (let i = 0; i < code.length;) {
    const char = code[i]!
    const next = code[i + 1]
    if (inTemplate) {
      if (char === '\\') i += 2
      else if (char === '`') { inTemplate = false; previous = 'value'; i++ }
      else if (char === '$' && next === '{') { templates.push(0); inTemplate = false; previous = '{'; i += 2 }
      else i++
      continue
    }
    if (char === '/' && (next === '/' || next === '*')) {
      const line = next === '/'
      let end = i + 2
      if (line) {
        while (end < code.length && !/[\n\r\u2028\u2029]/.test(code[end]!)) end++
      } else {
        const close = code.indexOf('*/', end)
        end = close < 0 ? code.length : close + 2
      }
      const content = code.slice(i + 2, line ? end : Math.max(i + 2, end - 2))
      const replacement = sourceMapReplacement(content, !line)
      if (replacement !== undefined) {
        output += code.slice(copied, i) + replacement
        copied = end
      }
      i = end
      continue
    }
    if (char === '"' || char === "'") {
      i++
      while (i < code.length && code[i] !== char) i += code[i] === '\\' ? 2 : 1
      i++
      previous = 'value'
      continue
    }
    if (char === '`') { inTemplate = true; i++; continue }
    if (char === '/') {
      const division = previous === 'value' || previous === ')' || previous === ']' || previous === '++' || previous === '--'
      if (!division) {
        let end = i + 1
        let group = false
        while (end < code.length && code[end] !== '\n' && code[end] !== '\r') {
          const current = code[end]!
          if (current === '\\') { end += 2; continue }
          if (current === '[') group = true
          else if (current === ']') group = false
          else if (current === '/' && !group) { end++; break }
          end++
        }
        while (end < code.length && /[a-z]/i.test(code[end]!)) end++
        i = end
        previous = 'value'
        continue
      }
    }
    if (/\s/.test(char)) { i++; continue }
    if (/[\w$]/.test(char) || char.charCodeAt(0) > 127) {
      let end = i + 1
      while (end < code.length && (/[\w$]/.test(code[end]!) || code[end]!.charCodeAt(0) > 127)) end++
      const word = code.slice(i, end)
      // Keep the header across "for await", but treat obj.if() as an ordinary call.
      if (previous !== 'for' || word !== 'await') {
        previous = previous !== '.' && (regexKeywords.has(word) || statementHeads.has(word)) ? word : 'value'
      }
      i = end
      continue
    }
    if (char === '{' && templates.length) templates[templates.length - 1]!++
    if (char === '}' && templates.length) {
      if (templates[templates.length - 1] === 0) {
        templates.pop()
        inTemplate = true
        i++
        continue
      }
      templates[templates.length - 1]!--
    }
    if ((char === '+' || char === '-') && next === char) {
      previous = char + char
      i += 2
      continue
    }
    if (char === '(') controlParens.push(statementHeads.has(previous))
    previous = char === ')' && controlParens.pop() ? 'statement' : char
    i++
  }
  return output + code.slice(copied)
}

/** Evaluates through a script element, which works with a CSP that has no `unsafe-eval`. */
function evaluate(code: string, label: string, nonce?: string): Factory {
  const slot = `__stage_${crypto.getRandomValues(new Uint32Array(2)).join('_')}`
  const scope = globalThis as unknown as Record<string, Factory | undefined>
  const script = document.createElement('script')
  if (nonce) script.nonce = nonce
  // sourceURL gives DevTools a stable identity; without it Firefox tries to resolve
  // source maps against a null script URL inside about:srcdoc and logs URL errors.
  const name = label.split('/').map(part => encodeURIComponent(part)).join('/')
  script.textContent = `globalThis.${slot} = ${sanitizeModuleCode(code)}\n//# sourceURL=stage-engine/${name}.js`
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
    try {
      evaluate(code, `module/${name}`, nonce)(load, exports)
    } catch (error) {
      // Drop the placeholder so a later load() with reused artifacts can retry.
      loaded.delete(name)
      throw error
    }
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

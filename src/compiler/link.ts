import { parse } from '@babel/parser'
import type { Identifier, StringLiteral } from '@babel/types'
import { sourceMapReplacement } from '../core/source-map.ts'
import { boundNames, importReferences } from './references.ts'

export interface LinkedModule {
  code: string
  imports: string[]
}

const nameOf = (node: Identifier | StringLiteral) => (node.type === 'Identifier' ? node.name : node.value)

/**
 * Turns an ES module into a function expression that receives its imports. The result does not depend on
 * import maps, bundlers or URLs, so it travels inside a JSON document.
 */
export function linkModule(source: string): LinkedModule {
  // Babel decodes escaped identifier names in tokens at every scope. Collect
  // them only when a Unicode escape could hide a collision from the raw scan.
  const { program, comments, tokens } = parse(source, {
    sourceType: 'module', createImportExpressions: true, createParenthesizedExpressions: true,
    tokens: source.includes('\\u'),
  })
  let prefix = '__stage'
  while (source.includes(prefix) || tokens?.some(token => token.type.label === 'name' && token.value.startsWith(prefix))) prefix += '_'
  const imports = new Map<string, string>()
  const bindings = new Map<string, string>()
  const exports: string[] = []
  const stars: string[] = []
  const publish = (name: string, value: string) => exports.push(`${prefix}define(${JSON.stringify(name)}, () => ${value});`)

  // Imports and re-exports are hoisted, even if they follow the code that uses them.
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration' && node.type !== 'ExportAllDeclaration') continue
    if (!node.source) continue
    const name = node.source.value
    const module = imports.get(name) ?? `${prefix}${imports.size}`
    imports.set(name, module)
    if (node.type !== 'ImportDeclaration') continue
    for (const item of node.specifiers) {
      const local = item.local.name
      if (item.type === 'ImportNamespaceSpecifier') bindings.set(local, module)
      else {
        const key = item.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(item.imported)
        bindings.set(local, `${module}[${JSON.stringify(key)}]`)
      }
    }
  }

  const edits = importReferences(program, bindings, prefix)
  for (const node of program.body) {
    const start = node.start!
    const end = node.end!
    if (node.type === 'ImportDeclaration') {
      edits.push({ start, end, text: ';' })
    } else if (node.type === 'ExportDefaultDeclaration') {
      const { declaration } = node
      const name = declaration.type === 'ClassDeclaration' || declaration.type === 'FunctionDeclaration' ? declaration.id?.name : undefined
      // Default expressions are evaluated once. A named declaration exports its binding.
      edits.push({ start, end: declaration.start!, text: name ? '' : `const ${prefix}default = ` })
      if (!name && (declaration.type === 'ClassDeclaration' || declaration.type === 'FunctionDeclaration')) edits.push({ start: end, end, text: ';' })
      publish('default', name ?? `${prefix}default`)
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration) {
        const { declaration } = node
        edits.push({ start, end: declaration.start!, text: '' })
        const names = declaration.type === 'VariableDeclaration' ? declaration.declarations.flatMap(item => boundNames(item.id)) : [((declaration as { id: Identifier }).id).name]
        names.forEach(name => publish(name, name))
      } else {
        const module = node.source && imports.get(node.source.value)
        for (const item of node.specifiers) {
          if (item.type === 'ExportSpecifier') {
            const local = nameOf(item.local)
            publish(nameOf(item.exported), module ? `${module}[${JSON.stringify(local)}]` : bindings.get(local) ?? local)
          } else if (item.type === 'ExportNamespaceSpecifier') publish(nameOf(item.exported), module!)
        }
        edits.push({ start, end, text: ';' })
      }
    } else if (node.type === 'ExportAllDeclaration') {
      const module = imports.get(node.source.value)
      stars.push(`for (const key of ${prefix}Object.keys(${module})) if (key !== 'default' && !${prefix}Object.hasOwn(${prefix}exports, key)) ${prefix}define(key, () => ${module}[key]);`)
      edits.push({ start, end, text: ';' })
    }
  }

  for (const comment of comments ?? []) {
    const text = sourceMapReplacement(comment.value, comment.type === 'CommentBlock')
    if (text === undefined) continue
    const start = comment.start!, end = comment.end!
    if (edits.some(edit => edit.start <= start && edit.end >= end)) continue
    edits.push({ start, end, text })
  }
  // Define accessors before loading dependencies so cycles can observe hoisted functions.
  const header = [
    `const ${prefix}define = (key, get) => ${prefix}Object.defineProperty(${prefix}exports, key, { enumerable: true, get });`,
    `const ${prefix}read = value => value;`,
    ...exports,
    ...Array.from(imports, ([name, module]) => `const ${module} = ${prefix}import(${JSON.stringify(name)});`),
    ...stars,
  ]
  let body = ''
  let offset = 0
  for (const { start, end, text } of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
    body += source.slice(offset, start) + text
    offset = end
  }
  return {
    // Capture the intrinsic outside the module, which may declare its own Object.
    code: `(${prefix}Object => (${prefix}import, ${prefix}exports) => {\n"use strict";\n${header.join('\n')}\n${body}${source.slice(offset)}\n})(Object)`,
    imports: [...imports.keys()],
  }
}

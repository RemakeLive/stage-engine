import { parse } from '@babel/parser'
import type { Expression, Identifier, ObjectProperty, Pattern, StringLiteral } from '@babel/types'
import { sourceMapReplacement } from '../core/source-map.ts'

export interface LinkedModule {
  code: string
  imports: string[]
}

const nameOf = (node: Identifier | StringLiteral) => (node.type === 'Identifier' ? node.name : node.value)

function boundNames(node: Pattern | Identifier | Expression | null): string[] {
  if (!node) return []
  if (node.type === 'Identifier') return [node.name]
  if (node.type === 'AssignmentPattern') return boundNames(node.left as Identifier)
  if (node.type === 'ArrayPattern') return node.elements.flatMap(item => boundNames((item?.type === 'RestElement' ? item.argument : item) as Identifier))
  if (node.type === 'ObjectPattern') return node.properties.flatMap(item => boundNames((item.type === 'RestElement' ? item.argument : (item as ObjectProperty).value) as Identifier))
  return []
}

/**
 * Turns an ES module into a function expression that receives its imports. The result does not depend on
 * import maps, bundlers or URLs, so it travels inside a JSON document.
 */
export function linkModule(source: string): LinkedModule {
  const { program, comments } = parse(source, { sourceType: 'module', createImportExpressions: true })
  const imports = new Set<string>()
  const header: string[] = []
  const footer: string[] = []
  const edits: Array<{ start: number; end: number; text: string }> = []
  const publish = (name: string, value: string) => footer.push(`__exports[${JSON.stringify(name)}] = ${value};`)
  const load = (name: string) => {
    imports.add(name)
    return `__import(${JSON.stringify(name)})`
  }

  const walk = (node: { type?: string; start?: number | null; end?: number | null; [key: string]: unknown } | null) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'ImportExpression') {
      throw new Error('dynamic import() is not supported inside stage components; use a static import')
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(item => walk(item as typeof node))
      else if (value && typeof value === 'object' && 'type' in (value as object)) walk(value as typeof node)
    }
  }
  walk(program as never)

  for (const node of program.body) {
    const start = node.start!
    const end = node.end!
    if (node.type === 'ImportDeclaration') {
      const module = load(node.source.value)
      const names: string[] = []
      for (const item of node.specifiers) {
        if (item.type === 'ImportNamespaceSpecifier') header.push(`const ${item.local.name} = ${module};`)
        else names.push(`${JSON.stringify(item.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(item.imported))}: ${item.local.name}`)
      }
      if (names.length) header.push(`const { ${names.join(', ')} } = ${module};`)
      if (!node.specifiers.length) header.push(`${module};`)
      edits.push({ start, end, text: '' })
    } else if (node.type === 'ExportDefaultDeclaration') {
      const { declaration } = node
      const name = 'id' in declaration && declaration.type !== 'ClassExpression' && declaration.type !== 'FunctionExpression' ? (declaration.id as Identifier | null)?.name : undefined
      edits.push({ start, end: declaration.start!, text: name ? '' : '__exports.default = ' })
      if (name) publish('default', name)
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration) {
        const { declaration } = node
        edits.push({ start, end: declaration.start!, text: '' })
        const names = declaration.type === 'VariableDeclaration' ? declaration.declarations.flatMap(item => boundNames(item.id as Identifier)) : [((declaration as { id: Identifier }).id).name]
        names.forEach(name => publish(name, name))
      } else {
        const module = node.source && load(node.source.value)
        for (const item of node.specifiers) {
          if (item.type === 'ExportSpecifier') publish(nameOf(item.exported), module ? `${module}[${JSON.stringify(item.local.name)}]` : item.local.name)
          else if (item.type === 'ExportNamespaceSpecifier') publish(item.exported.name, module!)
        }
        edits.push({ start, end, text: '' })
      }
    } else if (node.type === 'ExportAllDeclaration') {
      footer.push(`for (const [key, value] of Object.entries(${load(node.source.value)})) if (key !== 'default') __exports[key] ??= value;`)
      edits.push({ start, end, text: '' })
    }
  }

  for (const comment of comments ?? []) {
    const text = sourceMapReplacement(comment.value, comment.type === 'CommentBlock')
    if (text === undefined) continue
    const start = comment.start!, end = comment.end!
    if (edits.some(edit => edit.start <= start && edit.end >= end)) continue
    edits.push({ start, end, text })
  }
  let body = source
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) body = body.slice(0, start) + text + body.slice(end)
  return {
    code: `(__import, __exports) => {\n"use strict";\n${header.join('\n')}\n${body}\n${footer.join('\n')}\n}`,
    imports: [...imports],
  }
}

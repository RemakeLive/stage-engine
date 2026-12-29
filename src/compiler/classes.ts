import { parse, parseExpression, type ParserOptions } from '@babel/parser'
import type { Expression } from '@babel/types'
import { parseTemplate } from '@vizejs/wasm'

interface TemplateNode {
  children?: TemplateNode[]
  props?: Array<{ type: string; name: string; arg?: string; value?: string; exp?: string }>
}

const options: ParserOptions = { sourceType: 'module', plugins: ['typescript'], errorRecovery: true }

/** Every string literal and object key: a superset of the classes the code may produce. */
function literals(root: unknown, found: string[]) {
  const pending = [root]
  while (pending.length) {
    const node = pending.pop()
    if (Array.isArray(node)) pending.push(...node)
    else if (typeof node === 'object' && node !== null && 'type' in node) {
      const row = node as Record<string, any>
      if (row.type === 'StringLiteral') found.push(row.value)
      if (row.type === 'TemplateElement') found.push(row.value.raw)
      if (row.type === 'ObjectProperty' && !row.computed && row.key.type === 'Identifier') found.push(row.key.name)
      for (const [key, value] of Object.entries(row)) if (key !== 'loc' && typeof value === 'object') pending.push(value)
    }
  }
}

/** Inspect literal v-bind objects without treating e.g. a title of "hidden" as a class. */
function boundClasses(node: Expression, found: string[]) {
  if (node.type === 'ConditionalExpression') {
    boundClasses(node.consequent, found)
    boundClasses(node.alternate, found)
  }
  if (node.type !== 'ObjectExpression') return
  for (const prop of node.properties) {
    if (prop.type === 'SpreadElement') boundClasses(prop.argument, found)
    if (prop.type !== 'ObjectProperty') continue
    const { key } = prop
    if (key.type === 'StringLiteral' ? key.value === 'class' : !prop.computed && key.type === 'Identifier' && key.name === 'class') {
      literals(prop.value, found)
    }
  }
}

/** Class candidates of a component. WindRust decides which of them are utilities. */
export function classCandidates(template: string, script: string) {
  const found: string[] = []
  const visit = (node: TemplateNode) => {
    for (const prop of node.props ?? []) {
      if (prop.type === 'ATTRIBUTE' && prop.name === 'class' && prop.value) found.push(prop.value)
      if (prop.name === 'bind' && prop.arg === 'class' && prop.exp) literals(parseExpression(prop.exp, options), found)
      if (prop.name === 'bind' && !prop.arg && prop.exp) boundClasses(parseExpression(prop.exp, options), found)
    }
    node.children?.forEach(visit)
  }
  if (template) visit(parseTemplate(template) as TemplateNode)
  if (script) literals(parse(script, options).program, found)
  return [...new Set(found.flatMap(value => value.split(/\s+/)).filter(Boolean))]
}

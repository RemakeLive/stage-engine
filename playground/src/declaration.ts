import { parse } from '@babel/parser'
import type { CallExpression, Expression, Node } from '@babel/types'

function macro(expression: Expression | null | undefined): CallExpression | undefined {
  if (expression?.type !== 'CallExpression' || expression.callee.type !== 'Identifier') return
  if (expression.callee.name === 'defineProps') return expression
  if (expression.callee.name === 'withDefaults' && expression.arguments[0]?.type === 'CallExpression') return macro(expression.arguments[0])
}

function property(call: CallExpression, name: string) {
  const argument = call.arguments[0]
  if (argument?.type === 'ArrayExpression') {
    return argument.elements.find(item => item?.type === 'StringLiteral' && item.value === name)
  }
  const param = call.typeParameters?.params[0]
  const members = argument?.type === 'ObjectExpression' ? argument.properties : param?.type === 'TSTypeLiteral' ? param.members : []
  for (const member of members) {
    if (member.type !== 'ObjectProperty' && member.type !== 'TSPropertySignature') continue
    if (member.computed) continue
    const key = member.key
    if (key.type === 'Identifier' && key.name === name || key.type === 'StringLiteral' && key.value === name) return key
  }
}

/** Conservative, read-only navigation. Never evaluate expressions or modify a component. */
export function declaration(source: string, name: string) {
  const blocks = source.matchAll(/<!--[\s\S]*?-->|(<script\b[^>]*>)([\s\S]*?)<\/script\s*>/gi)
  for (const block of blocks) {
    const [, tag, code] = block
    if (!tag || !code || !/\ssetup(?:\s|>)/.test(tag)) continue
    const start = block.index + tag.length
    const span = (node: Node | null | undefined) => {
      if (node?.start == null || node.end == null) return
      const quote = Number(node.type === 'StringLiteral')
      return { start: start + node.start + quote, end: start + node.end - quote }
    }
    try {
      const file = parse(code, { sourceType: 'module', plugins: ['typescript'] })
      for (const stmt of file.program.body) {
        const calls = stmt.type === 'VariableDeclaration' ? stmt.declarations.map(item => macro(item.init))
          : stmt.type === 'ExpressionStatement' ? [macro(stmt.expression)] : []
        for (const call of calls) if (call) return span(property(call, name))
      }
    } catch { /* A draft can contain unfinished syntax. Leave it intact. */ }
  }
}

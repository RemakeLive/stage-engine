import type { Node, Program } from '@babel/types'

/** Names introduced by a declaration or destructuring pattern. */
export function boundNames(node: Node | null): string[] {
  switch (node?.type) {
    case 'Identifier': return [node.name]
    case 'RestElement': return boundNames(node.argument)
    case 'AssignmentPattern': return boundNames(node.left)
    case 'ArrayPattern': return node.elements.flatMap(boundNames)
    case 'ObjectPattern': return node.properties.flatMap(item => boundNames(item.type === 'RestElement' ? item.argument : item.value))
    default: return []
  }
}

interface Scope {
  parent?: Scope
  names: Set<string>
  vars: Set<string>
}

/** Resolve references after visiting declarations, including hoisted var and lexical TDZs. */
export function importReferences(program: Program, bindings: Map<string, string>, prefix: string) {
  const edits: Array<{ start: number; end: number; text: string }> = []
  const pending: Array<() => void> = []
  const root: Scope = { names: new Set(), vars: new Set() }

  function visit(node: Node, outer: Scope, inFunction: boolean, write = false, shorthand = false, unbound = false) {
    let scope = outer
    const nested = (names: string[] = [], ownVars = false) => {
      const local = new Set(names)
      scope = { parent: outer, names: local, vars: ownVars ? local : outer.vars }
    }
    switch (node.type) {
      case 'ImportDeclaration': case 'ExportSpecifier': case 'ExportNamespaceSpecifier': case 'PrivateName': return
      case 'ImportExpression': throw new Error('dynamic import() is not supported inside stage components; use a static import')
      case 'CallExpression': {
        // Direct eval can read local imports by name, outside the AST we rewrite.
        let callee = node.callee
        while (callee.type === 'ParenthesizedExpression') callee = callee.expression
        if (bindings.size && callee.type === 'Identifier' && callee.name === 'eval') {
          throw new Error('direct eval is not supported in modules with imported bindings')
        }
        break
      }
      case 'MetaProperty':
        if (node.meta.name === 'import') throw new Error('import.meta is not supported inside stage components')
        return
      case 'Identifier': {
        const value = bindings.get(node.name)
        if (!value) return
        pending.push(() => {
          for (let s: Scope | undefined = scope; s; s = s.parent) if (s.names.has(node.name)) return
          if (write) throw new Error(`cannot assign to import "${node.name}"`)
          // A bare call gets no namespace receiver. Starting it with "(" could
          // accidentally continue a previous statement that relies on ASI.
          // A literal __proto__: value would set the prototype instead of an own property.
          const key = node.name === '__proto__' ? '["__proto__"]' : node.name
          const text = (shorthand ? `${key}: ` : '') + (unbound ? `${prefix}read(${value})` : value)
          edits.push({ start: node.start!, end: node.end!, text })
        })
        return
      }
      case 'VariableDeclaration':
        for (const item of node.declarations) {
          const names = node.kind === 'var' ? scope.vars : scope.names
          for (const name of boundNames(item.id)) names.add(name)
        }
        break
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
      case 'ObjectMethod': case 'ClassMethod': case 'ClassPrivateMethod': {
        if (node.type === 'FunctionDeclaration' && node.id) outer.names.add(node.id.name)
        const names = node.params.flatMap(boundNames)
        if ('id' in node && node.id) names.push(node.id.name)
        nested(names)
        if ('computed' in node && node.computed) visit(node.key, outer, inFunction)
        for (const param of node.params) visit(param, scope, true)
        // Variables in the body don't shadow references in parameter defaults.
        const vars = new Set<string>()
        visit(node.body, { parent: scope, names: vars, vars }, true)
        return
      }
      case 'ClassDeclaration': case 'ClassExpression':
        if (node.type === 'ClassDeclaration' && node.id) outer.names.add(node.id.name)
        nested(node.id ? [node.id.name] : [])
        break
      case 'CatchClause': nested(boundNames(node.param ?? null)); break
      case 'ForOfStatement':
        if (node.await && !inFunction) throw new Error('top-level await is not supported inside stage components')
        nested()
        break
      case 'AwaitExpression':
        if (!inFunction) throw new Error('top-level await is not supported inside stage components')
        break
      case 'StaticBlock': nested([], true); break
      case 'BlockStatement': case 'SwitchStatement': case 'ForStatement': case 'ForInStatement': nested(); break
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'label' || key === 'loc') continue
      if ((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') && key === 'property' && !node.computed) continue
      if (key === 'key' && 'computed' in node && !node.computed) continue
      const target = (key === 'left' && ['AssignmentExpression', 'ForOfStatement', 'ForInStatement'].includes(node.type))
        || (key === 'argument' && node.type === 'UpdateExpression')
        || (write && key !== 'key' && key !== 'right' && ['ArrayPattern', 'ObjectPattern', 'AssignmentPattern', 'ObjectProperty', 'RestElement', 'ParenthesizedExpression'].includes(node.type))
      const current = node.type === 'SwitchStatement' && key === 'discriminant' ? outer : scope
      const short = node.type === 'ObjectProperty' && node.shorthand && key === 'value'
      const bare = key === 'callee' && (node.type === 'CallExpression' || node.type === 'OptionalCallExpression')
        || key === 'tag' && node.type === 'TaggedTemplateExpression' || unbound && node.type === 'ParenthesizedExpression'
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) visit(child, current, inFunction, target)
      } else if (value?.type) visit(value, current, inFunction, target, short, bare)
    }
  }
  visit(program, root, false)
  for (const resolve of pending) resolve()
  return edits
}

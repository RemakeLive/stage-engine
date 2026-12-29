import { expect, test } from 'vitest'
import { linkModule } from '../../src/compiler/link.ts'
import { sanitizeModuleCode } from '../../src/player/modules.ts'

test('linkModule drops source maps and rejects dynamic import', () => {
  const linked = linkModule('export const value = 1\n//# sourceMappingURL=\n')
  expect(linked.code).not.toMatch(/sourceMappingURL/)
  expect(linked.code).toContain('value = 1')
  expect(() => linkModule('export const ready = import("extra")')).toThrow(/dynamic import/)
})

test('sanitize-compatible empty sourceMappingURL never reaches linked output', () => {
  const linkedSource = 'const n = 1\nexport { n }\n//@ sourceMappingURL='
  const linked = linkModule(linkedSource)
  expect(linked.code).not.toMatch(/sourceMappingURL/)
  expect(linked.code).toContain('const n = 1')
  expect(evaluate(linkedSource).n).toBe(1)
})

test('preserves source-map text inside strings, templates and regular expressions', () => {
  const source = [
    'export const label = "//# sourceMappingURL=demo";',
    'export const single = \'/*# sourceMappingURL=demo */\';',
    'export const template = `first\n//# sourceMappingURL=inside\n${ { value: `nested ${1}` }.value }`;',
    'export const pattern = /[//]# sourceMappingURL=x/;',
    'export const ratio = 8 / 2 / 2;',
    '/*# sourceMappingURL=block.map */',
    '//# sourceMappingURL=end.map',
  ].join('\n')
  const linked = linkModule(source)
  expect(linked.code).not.toContain('block.map')
  expect(linked.code).not.toContain('end.map')
  const legacy = `(${linked.code})\n//# sourceMappingURL=legacy.map`
  const cleaned = sanitizeModuleCode(legacy)
  expect(cleaned).not.toContain('legacy.map')
  const exports: Record<string, unknown> = {}
  new Function(`return ${cleaned}`)()(() => ({}), exports)
  expect(exports.label).toBe('//# sourceMappingURL=demo')
  expect(exports.single).toBe('/*# sourceMappingURL=demo */')
  expect(exports.template).toBe('first\n//# sourceMappingURL=inside\nnested 1')
  expect(String(exports.pattern)).toBe('/[//]# sourceMappingURL=x/')
  expect(exports.ratio).toBe(2)
  const raw = `() => {\n${source.replaceAll('export const', 'const')}\n}\n//# sourceMappingURL=`
  expect(sanitizeModuleCode(raw)).toContain('//# sourceMappingURL=inside')
  expect(sanitizeModuleCode(raw)).not.toContain('block.map')
  expect(sanitizeModuleCode(raw)).not.toContain('end.map')
})

test.each(['', '\n', '\r', '\r\n', '\u2028', '\u2029', '\n\r\n\u2028\u2029'])(
  'removing a source-map block preserves return semantics across %j', breaks => {
    const body = `return/*# sourceMappingURL=${breaks}demo.map*/42`
    const linked = linkModule(`export function read() { ${body} }`).code
    const legacy = sanitizeModuleCode(`(_, exports) => { exports.read = () => { ${body} } }`)
    for (const code of [linked, legacy]) {
      expect(code).not.toContain('sourceMappingURL')
      expect(code).toContain(`return${breaks || ' '}42`)
      const exports = {} as { read: () => number | undefined }
      new Function(`return ${code}`)()(null, exports)
      expect(exports.read()).toBe(breaks ? undefined : 42)
    }
  },
)

test('legacy modules preserve regex statements after control flow and division after calls', async () => {
  const directive = '//# sourceMappingURL=real.map'
  const source = `async () => {
    const count = { if: n => n }
    let total = 0
    let remaining = 1
    if /* test */ (Boolean((true))) /[//# sourceMappingURL=x]/.test('x') && total++
    while (remaining--) /[//# sourceMappingURL=y]/.test('y') && total++
    for (const item of ['z']) /[//# sourceMappingURL=z]/.test(item) && total++
    for await (const item of ['w']) /[//# sourceMappingURL=w]/.test(item) && total++
    const half = count.if(total) / 2; ${directive}
    return half + (total) / 2
  }`
  const cleaned = sanitizeModuleCode(source)
  expect(cleaned).toBe(source.replace(directive, ''))
  expect(await new Function(`return (${cleaned})()`)()).toBe(4)
})

function evaluate(source: string, imports: Record<string, Record<string, unknown>> = {}) {
  const result: Record<string, any> = {}
  new Function(`return ${linkModule(source).code}`)()((id: string) => imports[id], result)
  return result
}

test('module bindings stay live through aliases, namespaces, defaults and re-exports', () => {
  const counter = evaluate(`
    export let count = 0
    export function inc() { count++ }
    export function read() { return count }
    export { count as default }
  `)
  const bridge = evaluate(`
    export * from 'counter'
    export * as ns from 'counter'
    export * as 'my-key' from 'counter'
    export { count as direct } from 'counter'
    import { count as local } from 'counter'
    export { local as indirect }
    export default local
  `, { counter })
  const consumer = evaluate(`
    import current, { count, count as alias, read } from 'counter'
    import * as ns from 'counter'
    import snapshot, { inc, direct, indirect, ns as relayed, 'my-key' as quoted, count as star } from 'bridge'
    export const before = count
    inc()
    export const values = () => [current, count, alias, ns.count, direct, indirect, relayed.count, quoted.count, star, read()]
    export { snapshot }
  `, { counter, bridge })
  expect(consumer.before).toBe(0)
  expect(consumer.values()).toEqual(Array(10).fill(1))
  counter.inc()
  expect(consumer.values()).toEqual(Array(10).fill(2))
  expect(consumer.snapshot).toBe(0)
})

test('rewriting import references respects lexical scope, property keys and receivers', () => {
  const counter = evaluate('export let count = 2; export const receiver = function () { return this }')
  const subject = evaluate(`
    import { count, receiver } from 'counter'
    const object = { count, [count]: count, receiver() { return count } }
    const shadow = ({ count }) => () => count
    function hoisted() { if (false) { var count = 3 } return count }
    let block, caught, loop
    { const count = 4; block = count }
    try { throw 5 } catch (count) { caught = count }
    for (let count of [6]) loop = count
    export const result = [count, object.count, object[2], object.receiver(), shadow({count: 3})(),
      hoisted(), block, caught, loop, receiver(), receiver?.()]
  `, { counter })
  expect(subject.result).toEqual([2, 2, 2, 2, 3, undefined, 4, 5, 6, undefined, undefined])
})

test('rejects unsupported module operations while linking', () => {
  for (const statement of ['count++', 'count = 1', '({ count } = {})']) {
    expect(() => linkModule(`import { count } from 'counter'; ${statement}`)).toThrow(/assign.*import/)
  }
  expect(() => linkModule('export const pending = await ready')).toThrow(/top-level await/)
  expect(() => linkModule('export const url = import.meta.url')).toThrow(/import.meta/)
})

test('generated identifiers do not capture local names, imports or parameter defaults', () => {
  const result = evaluate(`
    export const Object = null
    const __stage0 = 8
    export function lookup(n = value) { var value = 9; return [n, value, __stage0] }
    import { value } from 'extra'
  `, { extra: { value: 7 } })
  expect(result.Object).toBeNull()
  expect(result.lookup()).toEqual([7, 9, 8])
})

test('an imported __proto__ shorthand creates an enumerable own property', () => {
  const extra = { value: { id: 7 } }
  const { object } = evaluate(`
    import { value as __proto__ } from 'extra'
    export const object = { __proto__ }
  `, { extra })
  expect(Object.getPrototypeOf(object)).toBe(Object.prototype)
  expect(Object.keys(object)).toEqual(['__proto__'])
  expect(object.__proto__).toBe(extra.value)
  expect(JSON.stringify(object)).toBe('{"__proto__":{"id":7}}')
})

test('escaped generated names cannot collide with module or nested bindings', () => {
  const result = evaluate(String.raw`
    import { value } from 'extra'
    const __st\u0061ge0 = 4
    export const total = value + __st\u0061ge0
    export const read = (__sta\u{67}e_0) => value + __sta\u{67}e_0
  `, { extra: { value: 7 } })
  expect(result.total).toBe(11)
  expect(result.read(8)).toBe(15)
})

test('direct eval with imported bindings fails at link time, indirect calls and methods still work', () => {
  for (const call of ["eval('value')", "((eval))('value')"]) {
    expect(() => linkModule(`import { value } from 'extra'; export const read = () => ${call}`)).toThrow(/direct eval.*import/)
  }
  const { result } = evaluate(`
    import { value } from 'extra'
    const reader = { eval() { return value } }
    export const result = [reader.eval(), (0, eval)('2 + 1'), eval?.('2 + 2')]
  `, { extra: { value: 7 } })
  expect(result).toEqual([7, 3, 4])
  expect(evaluate("const value = 5; export const local = eval('value')").local).toBe(5)
})

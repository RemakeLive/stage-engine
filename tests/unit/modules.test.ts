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
  const linked = linkModule('const n = 1\nexport { n }\n//@ sourceMappingURL=')
  expect(linked.code).not.toMatch(/sourceMappingURL/)
  expect(linked.code).toContain('const n = 1')
  expect(linked.code).toContain('__exports["n"] = n')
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

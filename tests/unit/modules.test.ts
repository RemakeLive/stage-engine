import { expect, test } from 'vitest'
import { linkModule } from '../../src/compiler/link.ts'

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

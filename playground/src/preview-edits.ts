import type { Artifact } from '../../src/index.ts'

// Only patch literal output in trusted, precompiled examples. Leave the script,
// template markup, bindings, selectors and style boundaries byte-for-byte intact.
export function previewEdit(original: string, source: string, artifact: Artifact): Artifact | undefined {
  if (original === source) return artifact
  const template = '<template>'
  const style = '<style scoped>'
  const start = original.indexOf(template)
  const end = original.indexOf('</template>', start)
  if (start < 0 || end < 0 || !source.startsWith(original.slice(0, start + template.length))) return
  const endNext = source.indexOf('</template>', start)
  if (endNext < 0) return
  let { code, css } = artifact
  const before = original.slice(start, end)
  const after = source.slice(start, endNext)
  if (before !== after) {
    // Only standalone text nodes with an unambiguous generated string literal.
    const labels = (text: string) => [...text.matchAll(/>(\s*)([^<>{}\s][^<>{}\n]*?)(\s*)</g)]
    const [old, extra] = labels(before)
    const [next, added] = labels(after)
    if (!old || !next || extra || added) return
    const from = old[2]!
    const to = next[2]!
    const position = old.index + 1 + old[1]!.length
    if (before.slice(0, position) + to + before.slice(position + from.length) !== after) return
    if (/\s{2}|[\r\t]|&[#a-z]/i.test(to)) return
    const literal = code.match(/"[^"\\\n]*"/g)?.filter(value => value.slice(1, -1).trim() === from)
    if (literal?.length !== 1) return
    const value = literal[0]!.slice(1, -1).replace(from, () => to)
    code = code.replace(literal[0]!, () => JSON.stringify(value))
  }

  const tail = original.slice(end)
  const edited = source.slice(endNext)
  if (tail !== edited) {
    const styles = tail.indexOf(style)
    if (styles < 0 || !edited.startsWith(tail.slice(0, styles + style.length))) return
    const rules = (s: string) => s.split(/(\{[^{}]*\})/)
    const from = rules(tail)
    const to = rules(edited)
    const output = rules(css)
    if (from.length !== to.length || from.length > output.length) return
    // Utility CSS precedes the scoped rules in the component artifact.
    const offset = output.length - from.length
    for (let i = 0; i < from.length; i++) {
      if (from[i] === to[i]) continue
      // Plain declarations only. Nested rules and Vue CSS bindings need the real compiler.
      if (i % 2 === 0 || from[i] !== output[offset + i]) return
      if (!/^\{[\w\s:;#.,%()+/-]*\}$/.test(to[i]!) || to[i]!.includes('v-bind')) return
      output[offset + i] = to[i]!
    }
    css = output.join('')
  }
  return { ...artifact, code, css }
}

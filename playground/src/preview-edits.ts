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
    // Patch simple text nodes, suffixes after interpolation and static
    // accessible name. The entire surrounding template must still match.
    const labels = (text: string) => [
      ...[...text.matchAll(/(>|}})(\s*)([^<>{}\s][^<>{}\n]*?)(\s*)</g)].map(match => ({
        start: match.index + match[1]!.length + match[2]!.length, text: match[3]!, attribute: false,
      })),
      ...[...text.matchAll(/\saria-label="([^"<>&{}]+)"/g)].map(match => ({
        start: match.index + match[0].length - match[1]!.length - 1, text: match[1]!, attribute: true,
      })),
    ]
    const from = labels(before)
    const to = labels(after)
    if (from.length !== to.length) return
    const changed = from.flatMap((item, i) => item.text === to[i]!.text ? [] : [{ ...item, value: to[i]!.text }])
    const strings = [...code.matchAll(/"[^"\\\n]*"/g)]
    const patches = new Map<number, string>()
    let checked = before
    for (const { text: old, start, attribute, value } of changed.sort((a, b) => b.start - a.start)) {
      if (/\s{2}|[\r\t]|&[#a-z]/i.test(value)) return
      checked = checked.slice(0, start) + value + checked.slice(start + old.length)
      const parts = strings.filter(match => match[0].slice(1, -1).trim() === old)
      if (parts.length !== 1) return
      const part = parts[0]!
      if (attribute && !code.slice(0, part.index).endsWith('"aria-label": ')) return
      const replaced = part[0].slice(1, -1).replace(old, () => value)
      patches.set(part.index, JSON.stringify(replaced))
    }
    if (checked !== after) return
    // Use original offsets: a new label can have the same text as another old label.
    code = code.replace(/"[^"\\\n]*"/g, (literal, index: number) => patches.get(index) ?? literal)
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

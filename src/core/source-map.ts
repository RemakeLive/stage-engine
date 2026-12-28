/** A block comment separates tokens and its line breaks affect automatic semicolon insertion. */
export function sourceMapReplacement(content: string, block: boolean) {
  if (!/^[#@]\s*sourceMappingURL\s*=/.test(content)) return undefined
  // The terminator of a line comment is already outside its range.
  return block ? content.replace(/[^\r\n\u2028\u2029]+/g, '') || ' ' : ''
}

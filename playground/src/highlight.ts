const escape = (text: string) => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!)
const tokens = /(<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(?<![:\w])\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(<\/?[\w-]+|\/?>)|(#[\da-f]{3,8}\b|(?<![\w#-])-?\d*\.?\d+(?:px|em|rem|%|ms|s|deg|cqw|vw|vh)?\b)|\b(const|let|function|return|import|from|export|default|if|else|for|of|in|new|true|false|null|undefined|async|await|type|interface)\b|([@:#]?[\w-]+)(?=\s*[=:](?!:))/gi
const names = ['comment', 'string', 'tag', 'number', 'keyword', 'name']

/** Colours for Vue, CSS, JavaScript and JSON. It does not check the syntax: the compiler does. */
export function highlight(source: string) {
  let html = ''
  let last = 0
  for (const match of source.matchAll(tokens)) {
    html += escape(source.slice(last, match.index))
    html += `<i class="${names[match.slice(1).findIndex(Boolean)]}">${escape(match[0])}</i>`
    last = match.index + match[0].length
  }
  return html + escape(source.slice(last))
}

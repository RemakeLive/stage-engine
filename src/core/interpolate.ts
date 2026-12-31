import type { MotionValue } from './types.ts'

// URLs and custom property names can contain digits, but they are not values.
const namePattern = /url\([^)]*\)|--[\w-]+/
const colorPattern = new RegExp(`${namePattern.source}|#([\\da-f]{8}|[\\da-f]{6}|[\\da-f]{3,4})\\b`, 'gi')
const numberPattern = new RegExp(`${namePattern.source}|([-+]?(?:\\d*\\.)?\\d+(?:e[-+]?\\d+)?)`, 'gi')

function expandColors(value: string) {
  return value.replace(colorPattern, (match, hex?: string) => {
    if (!hex) return match
    const full = hex.length < 5 ? [...hex].map(digit => digit + digit).join('') : hex
    const channel = (index: number) => parseInt(full.slice(index, index + 2), 16)
    const alpha = full.length === 8 ? +(channel(6) / 255).toFixed(4) : 1
    return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${alpha})`
  })
}

/** Splits a value into its numbers and the text around them. */
function parse(value: string) {
  const numbers: number[] = []
  const shape: string[] = []
  let last = 0
  for (const { 0: match, 1: number, index } of value.matchAll(numberPattern)) {
    if (number === undefined) continue
    shape.push(value.slice(last, index))
    numbers.push(Number(number))
    last = index + match.length
  }
  shape.push(value.slice(last))
  return { numbers, shape }
}

/**
 * Numbers are interpolated directly. Strings with the same structure interpolate every number
 * they contain, and any other pair switches at the end of the segment.
 */
export function interpolator(from: MotionValue, to: MotionValue): (progress: number) => MotionValue {
  if (typeof from === 'number' && typeof to === 'number') return t => from + (to - from) * t
  const { numbers: a, shape: startShape } = parse(expandColors(String(from)))
  const { numbers: b, shape } = parse(expandColors(String(to)))
  if (!b.length || startShape.length !== shape.length || startShape.some((part, i) => part.trim() !== shape[i]!.trim())) {
    return t => (t < 1 ? from : to)
  }
  const integers = shape.map(part => /rgba?\($/i.test(part.trimEnd()))
  return t => {
    if (t === 0) return from
    if (t === 1) return to
    let color = -1
    return shape.reduce((text, part, i) => {
      if (integers[i - 1]) color = 0
      else if (color >= 0) color++
      const value = a[i - 1]! + (b[i - 1]! - a[i - 1]!) * t
      return text + (color >= 0 && color < 3 ? Math.min(255, Math.max(0, Math.round(value))) : +value.toFixed(4)) + part
    })
  }
}

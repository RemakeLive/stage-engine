import type { MotionValue } from './types.ts'

const numberPattern = /[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi

function expandColors(value: string) {
  return value.replace(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b/gi, (_, hex: string) => {
    const full = hex.length < 5 ? [...hex].map(digit => digit + digit).join('') : hex
    const channel = (index: number) => parseInt(full.slice(index, index + 2), 16)
    const alpha = full.length === 8 ? +(channel(6) / 255).toFixed(4) : 1
    return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${alpha})`
  })
}

/**
 * Numbers are interpolated directly. Strings with the same structure interpolate every number
 * they contain, and any other pair switches at the end of the segment.
 */
export function interpolator(from: MotionValue, to: MotionValue): (progress: number) => MotionValue {
  if (typeof from === 'number' && typeof to === 'number') return t => from + (to - from) * t
  const start = expandColors(String(from))
  const end = expandColors(String(to))
  const shape = end.split(numberPattern)
  const a = start.match(numberPattern)?.map(Number) ?? []
  const b = end.match(numberPattern)?.map(Number) ?? []
  const startShape = start.split(numberPattern)
  if (!b.length || startShape.length !== shape.length || startShape.some((part, i) => part.trim() !== shape[i]!.trim())) {
    return t => (t < 1 ? from : to)
  }
  const integers = shape.map(part => /rgba?\($/.test(part.trimEnd()))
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

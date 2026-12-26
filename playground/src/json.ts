import type { Json } from '../../src/index.ts'

/** Plain text stays readable; everything else is JSON. */
export function toText(value: unknown): string {
  if (typeof value !== 'string') return value === undefined ? '' : JSON.stringify(value)
  try {
    JSON.parse(value)
    return JSON.stringify(value)
  } catch {
    return value
  }
}

export function fromText(text: string): Json {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

import { ref, readonly, watch } from 'vue'

export const localeNames = {
  en: 'English',
  es: 'Español',
  'zh-CN': '简体中文',
  hi: 'हिन्दी',
} as const

export type Locale = keyof typeof localeNames
export type LocalePair = readonly [chinese: string, hindi: string]
export type LocalePairs = Readonly<Record<string, LocalePair>>
export type Values = Record<string, string | number>

const storage = 'stage-engine:locale'
function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(localeNames, value)
}

export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const parts = language.toLowerCase().split('-')
    if (parts[0] === 'zh' && !parts.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part))) return 'zh-CN'
    if (isLocale(parts[0])) return parts[0]
  }
  return 'en'
}

function savedLocale(): Locale {
  try {
    const saved = localStorage.getItem(storage)
    if (isLocale(saved)) return saved
  } catch { /* Storage is optional. */ }
  return typeof navigator === 'undefined' ? 'en' : detectLocale(navigator.languages)
}

const current = ref<Locale>(savedLocale())
export const locale = readonly(current)

export function setLocale(value: unknown) {
  if (!isLocale(value)) return
  current.value = value
  try { localStorage.setItem(storage, value) } catch { /* Session only. */ }
}

watch(current, value => {
  if (typeof document !== 'undefined') document.documentElement.lang = value
}, { immediate: true })

const numberFormats = new Map<string, Intl.NumberFormat>()
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  const language = current.value
  const key = language + (options ? JSON.stringify(options) : '')
  let format = numberFormats.get(key)
  if (!format) {
    format = new Intl.NumberFormat(language, options)
    numberFormats.set(key, format)
  }
  return format.format(value)
}

export function interpolate(template: string, values: Values = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!Object.hasOwn(values, name)) return match
    const value = values[name]!
    return typeof value === 'number' ? formatNumber(value) : value
  })
}

export function translatePair(es: string, en: string, extra: LocalePair | undefined, language = current.value): string {
  if (language === 'es') return es
  if (language === 'zh-CN') return extra?.[0] ?? en
  if (language === 'hi') return extra?.[1] ?? en
  return en
}

export function searchText(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').trim()
}

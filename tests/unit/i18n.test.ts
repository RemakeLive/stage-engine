import { afterEach, describe, expect, it } from 'vitest'
import { localizeDiagnostic, translations as studioEnglish } from '../../playground/src/i18n.ts'
import { studioLocales } from '../../playground/src/i18n-studio-locales.ts'
import { nativeLocales } from '../../playground/src/i18n-native-locales.ts'
import { translations as sceneEnglish } from '../../extensions/stage-characters/src/i18n.ts'
import { sceneLocales } from '../../extensions/stage-characters/src/extra-locales.ts'
import { detectLocale, formatNumber, interpolate, locale, searchText, setLocale } from '../../playground/src/locale.ts'

const placeholders = (text: string) => text.match(/\{\w+\}/g)?.sort() ?? []

afterEach(() => setLocale('en'))

describe('editor locale catalogs', () => {
  it('provides translations for all existing Studio and Scene Editor messages', () => {
    expect(Object.keys(studioLocales).sort()).toEqual(Object.keys(studioEnglish).sort())
    for (const [key, text] of Object.entries(studioEnglish)) expect(placeholders(text), key).toEqual(placeholders(key))
    for (const [key, text] of Object.entries(sceneEnglish)) {
      expect(sceneLocales).toHaveProperty([key])
      expect(placeholders(text), key).toEqual(placeholders(key))
    }
  })

  it('preserves placeholders in the added locale catalogs', () => {
    for (const catalog of [studioLocales, nativeLocales, sceneLocales]) {
      for (const [key, [zh, hi]] of Object.entries(catalog)) {
        expect(zh.trim(), key).not.toBe('')
        expect(hi.trim(), key).not.toBe('')
        expect(placeholders(zh), key).toEqual(placeholders(key))
        expect(placeholders(hi), key).toEqual(placeholders(key))
      }
    }
  })
})

describe('editor locale behavior', () => {
  it('selects supported browser preferences and falls back to English', () => {
    expect(detectLocale(['fr-FR', 'es-PE'])).toBe('es')
    expect(detectLocale(['zh-Hans-SG'])).toBe('zh-CN')
    expect(detectLocale(['zh-Hant-TW', 'hi-IN'])).toBe('hi')
    expect(detectLocale(['fr-FR', 'en-US', 'es'])).toBe('en')
    expect(detectLocale(['zh-HK'])).toBe('en')
    expect(detectLocale([])).toBe('en')
    setLocale('hi')
    setLocale('__proto__')
    expect(locale.value).toBe('hi')
  })

  it('localizes editor errors while preserving identifiers and raw diagnostics', () => {
    setLocale('zh-CN')
    expect(localizeDiagnostic('No existe el componente "hero-title"')).toBe('组件“hero-title”不存在')
    expect(localizeDiagnostic('Invalid Stage 3D props.objects')).toBe('无效的 Stage 3D 参数：props.objects')
    expect(localizeDiagnostic('Unexpected token in Hero.vue:12')).toBe('Unexpected token in Hero.vue:12')
    setLocale('es')
    expect(localizeDiagnostic('No existe el componente "hero-title"')).toBe('No existe el componente "hero-title"')
  })

  it('formats numeric values for display and preserves string parameters', () => {
    setLocale('hi')
    expect(formatNumber(1234567.5)).toBe('12,34,567.5')
    expect(interpolate('{name} · {count}', { name: '1234567.5', count: 1234567.5 })).toBe('1234567.5 · 12,34,567.5')
    setLocale('es')
    expect(formatNumber(1.5)).toBe('1,5')
    expect(searchText('Animación')).toBe('animacion')
    expect(searchText('कीफ़्रेम')).toBe('कीफ़्रेम'.normalize('NFC'))
  })
})

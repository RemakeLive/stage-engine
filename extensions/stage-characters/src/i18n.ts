import { interpolate, translatePair, type LocalePairs, type Values } from '../../../playground/src/locale.ts'
import { sceneLocales } from './extra-locales.ts'

export { locale, formatNumber, type Locale } from '../../../playground/src/locale.ts'
import { rig } from './translations.ts'
export const translations = { ...rig, "Deshacer": "Undo", "Deshacer (Ctrl Z)": "Undo (Ctrl Z)", "Rehacer": "Redo", "Rehacer (Ctrl Mayús Z)": "Redo (Ctrl Shift Z)", "Idioma": "Language", "Movimiento": "Motion", "Adelante / atrás": "Forward / back", "Lateral": "Sideways", "Giro": "Twist", "Pausar": "Pause", "Reproducir": "Play", "Tiempo": "Time", "Duración": "Duration", "Bucle": "Loop" } as const
export type Message = keyof typeof translations
const extras: LocalePairs = sceneLocales

export function l(es: string, en: string, values?: Values): string {
  return interpolate(translatePair(es, en, Object.hasOwn(extras, es) ? extras[es] : undefined), values)
}

export function t(key: Message, values?: Values): string {
  return l(key, translations[key] ?? key, values)
}

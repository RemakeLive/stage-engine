import { ref, readonly, watch } from 'vue'
import { rig } from './translations.ts'
const translations = { ...rig, "Deshacer": "Undo", "Deshacer (Ctrl Z)": "Undo (Ctrl Z)", "Rehacer": "Redo", "Rehacer (Ctrl Mayús Z)": "Redo (Ctrl Shift Z)", "Idioma": "Language", "Movimiento": "Motion", "Adelante / atrás": "Forward / back", "Lateral": "Sideways", "Giro": "Twist", "Pausar": "Pause", "Reproducir": "Play", "Tiempo": "Time", "Duración": "Duration", "Bucle": "Loop" } as const
export type Message = keyof typeof translations
export type Locale = 'es' | 'en'
type Values = Record<string, string | number>
const storage = 'stage-engine:characters:locale'

function savedLocale(): Locale {
  try {
    const saved = localStorage.getItem(storage)
    if (saved === 'en' || saved === 'es') return saved
  } catch { /* Session only. */ }
  return typeof navigator !== 'undefined' && /^es(?:-|$)/i.test(navigator.language) ? 'es' : 'en'
}

const current = ref<Locale>(savedLocale())
export const locale = readonly(current)
export function setLocale(value: Locale) {
  if (value === 'es' || value === 'en') current.value = value
}

watch(current, value => {
  if (typeof document !== 'undefined') document.documentElement.lang = value
  try { localStorage.setItem(storage, value) } catch { /* Session only. */ }
}, { immediate: true })

export function t(key: Message, values: Values = {}): string {
  const template = current.value === 'en' ? (translations[key] ?? key) : key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => Object.hasOwn(values, name) ? String(values[name]) : match)
}

import { ref, readonly, watch } from 'vue'
import { details } from './i18n-details.ts'

const translations = {
  ...details,
  "Proyecto": "Project",
  "Empezar desde un ejemplo": "Start from an example",
  "Ejemplos": "Examples",
  "Física 3D": "3D physics",
  "Audiovisual": "Audiovisual",
  "Animación": "Animation",
  "Overlay": "Overlay",
  "Presentación": "Presentation",
  "Escena 3D": "3D scene",
  "Documento nuevo": "New document",
  "Abrir un archivo JSON": "Open a JSON file",
  "Guardar como JSON": "Save as JSON",
  "Atajos de teclado": "Keyboard shortcuts",
  "Abrir un documento": "Open a document",
  "Deshacer": "Undo",
  "Deshacer (Ctrl Z)": "Undo (Ctrl Z)",
  "Rehacer": "Redo",
  "Rehacer (Ctrl Mayús Z)": "Redo (Ctrl Shift Z)",
  "Nombre del proyecto": "Project name",
  "Descartar borrador": "Discard draft",
  "El archivo cambió": "File changed",
  "El archivo cambió. ¿Sobrescribir los cambios con este borrador?": "The file changed. Overwrite the changes with this draft?",
  "Hay cambios de código sin aplicar": "Unapplied code changes",
  "Sin aplicar": "Unapplied",
  "Cargando proyecto…": "Loading project…",
  "Compilando…": "Compiling…",
  "Guardado en este navegador": "Saved in this browser",
  "Otra pestaña guardó una versión distinta. Esta copia se guarda solo en esta pestaña. Para conservarla al cerrar, usa Proyecto → Guardar como JSON.": "Another tab saved a different version. This copy is saved in this tab only. To keep it after closing, use Project → Save as JSON.",
  "Otra pestaña guardó una versión distinta. No se pudo guardar esta copia. Usa Proyecto → Guardar como JSON.": "Another tab saved a different version. This copy could not be saved. Use Project → Save as JSON.",
  "Tema oscuro": "Dark theme",
  "Tema claro": "Light theme",
  "Exportar HTML": "Export HTML",
  "Contenido y biblioteca": "Contents and library",
  "Capas": "Layers",
  "Objetos": "Objects",
  "Biblioteca": "Library",
  "Cerrar el aviso": "Dismiss notice",
  "Tiempo, señales y audio": "Time, signals and audio",
  "Tiempo": "Time",
  "Señales": "Signals",
  "Audio": "Audio",
  "Activar audio": "Enable audio",
  "Silenciar mezcla": "Mute mix",
  "Restaurar volumen": "Restore volume",
  "Mostrar panel inferior": "Show bottom panel",
  "Ocultar panel inferior": "Hide bottom panel",
  "Panel": "Panel",
  "Zona visible": "Visible area",
  "Contenido": "Contents",
  "Lienzo": "Canvas",
  "Editar": "Edit",
  "Cerrar": "Close",
  "Diseño": "Design",
  "Movimiento": "Motion",
  "Código": "Code",
  "Control": "Control",
  "Ctrl Mayús Z": "Ctrl Shift Z",
  "Ctrl Z": "Ctrl Z",
  "Ctrl S": "Ctrl S",
  "Ctrl D": "Ctrl D",
  "Supr": "Delete",
  "Flechas": "Arrows",
  "Mayús + flechas": "Shift + arrows",
  "Espacio": "Space",
  "Ctrl Enter": "Ctrl Enter",
  "Alt al arrastrar": "Alt while dragging",
  "Ya existe la propiedad {name}": "Property {name} already exists",
  "Duplicar la capa": "Duplicate the layer",
  "Eliminar la capa": "Delete the layer",
  "Mover la capa 1 px, o cambiar de diapositiva si no hay capa elegida": "Move the layer by 1 px, or change slides when no layer is selected",
  "Mover la capa 10 px": "Move the layer by 10 px",
  "Reproducir o pausar; en una secuencia, avanzar": "Play or pause; in a sequence, advance",
  "Aplicar el código": "Apply code",
  "Ignorar las guías": "Ignore guides",
  "Se solicitó la descarga del HTML.": "HTML download requested.",
  "No se pudo guardar. Usa Proyecto → Guardar como JSON.": "Could not save. Use Project → Save as JSON.",
  "No se pudo leer el proyecto guardado.": "Could not read the saved project.",
  "Desde el principio": "From the beginning",
  "Anterior": "Previous",
  "Pausar": "Pause",
  "Reproducir": "Play",
  "Siguiente": "Next",
  "Paso {step} de {steps}": "Step {step} of {steps}",
  "Enviar {signal}": "Send {signal}",
  "{count} en cola": "{count} queued",
  "Velocidad": "Speed",
  "Tramo de reproducción": "Playback range",
  "Inicio (ms)": "Start (ms)",
  "Fin (ms)": "End (ms)",
  "Inicio en el cabezal": "Start at playhead",
  "Fin en el cabezal": "End at playhead",
  "Repetir tramo": "Loop range",
  "Fotograma anterior": "Previous frame",
  "Fotograma siguiente": "Next frame",
  "Al cargar": "On load",
  "Escenas": "Scenes",
  "Añadir escena": "Add scene",
  "Añadir desde la biblioteca": "Add from the library",
  "Esta escena está vacía.": "This scene is empty.",
  "Añade un bloque": "Add a block",
  "o una capa con uno de tus componentes.": "or a layer using one of your components.",
  "Duplicar {name}": "Duplicate {name}",
  "Duplicar": "Duplicate",
  "Desbloquear {name}": "Unlock {name}",
  "Bloquear {name}": "Lock {name}",
  "Bloquear en el lienzo": "Lock on the canvas",
  "Mostrar {name}": "Show {name}",
  "Ocultar {name}": "Hide {name}",
  "Mostrar": "Show",
  "Ocultar": "Hide",
  "Añadir capa con un componente": "Add layer with a component",
  "Añadir capa con…": "Add layer with…",
  "Componentes": "Components",
  "Eliminar {name}": "Delete {name}",
  "Eliminar": "Delete",
  "Componente nuevo": "New component",
  "Nombre de la señal": "Signal name",
  "Datos de la señal": "Signal data",
  "Enviar": "Send",
  "Cerrar todo": "Close all",
  "Una señal abre las escenas que la esperan. Las que envíes aparecerán aquí para repetirlas.": "Signals open scenes waiting for them. Sent signals appear here so you can repeat them.",
  "Se abren con una señal": "Open on a signal",
  "Para la escena actual": "For the current scene",
  "Buscar bloques": "Search blocks",
  "No hay bloques que coincidan.": "No matching blocks.",
  "Añadir {name}": "Add {name}",
  "Aviso": "Alert",
  "Regalo": "Gift",
  "Comentario": "Comment",
  "Transición": "Transition",
  "Rótulo": "Lower third",
  "Titular": "Headline",
  "Marcador": "Scoreboard",
  "Meta": "Goal",
  "Cinta": "Ticker",
  "Clasificación": "Ranking",
  "Gráfico": "Chart",
  "Cuenta atrás": "Countdown",
  "Vinilo": "Vinyl",
  "Pulso BPM": "BPM pulse",
  "Fondo": "Backdrop",
  "Añadir un bloque": "Add a block",
  "Idioma": "Language"
} as const

export type Message = keyof typeof translations
export type Locale = 'es' | 'en'
type Values = Record<string, string | number>
const storage = 'stage-engine:locale'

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

import {
  easings, emphasisNames, emphasize, enter, entranceNames, exit, validateDocument,
  type Emphasis, type Entrance, type Json, type Layer, type Motion, type Scene, type StageDocument,
} from '../index.ts'
import { variantControls, variantFor } from '../core/variants.ts'
import { acceptsControl, controlOverride, isBinding, resolveProps } from '../core/data.ts'
import { maxIdentifierLength } from '../core/validate.ts'
import { detachGroup, groupEdit } from './groups.ts'
import { type ContentSizes, groupFields, layoutFields, layoutKey } from '../core/layout.ts'

export interface Schema {
  type?: string | string[]
  description?: string
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
  items?: Schema
  enum?: readonly unknown[]
}

export type Args = Record<string, any>

export interface Command {
  description: string
  input: Schema
  /** Changes a private copy of the document. The other commands are run by the studio. */
  edit?: (document: StageDocument, args: Args, sizes?: ContentSizes) => StageDocument | void
  readOnly?: boolean
  /** Requires the editor server (JSON or MCP). */
  remote?: boolean
}

const text = (description: string): Schema => ({ type: 'string', description })
const number = (description: string): Schema => ({ type: 'number', description })
const integer = (description: string): Schema => ({ type: 'integer', description })
const flag = (description: string): Schema => ({ type: 'boolean', description })
const object = (description: string): Schema => ({ type: 'object', description })
export const input = (properties: Record<string, Schema> = {}, ...required: string[]): Schema =>
  ({ type: 'object', properties, required, additionalProperties: false })

const scene = text('Id de la escena')
const layer = text('Id de la capa')
const controlObject = text('ID del objeto dentro de la capa. Si se omite, se admiten todas las propiedades.')
const group = text('Id del grupo')
const motionIndex = integer('Posición del movimiento en la capa, desde 0')
const data = object('Datos JSON que leen las propiedades enlazadas con $from')

const sceneFields = 'name, start ("manual", "load" o { signal, where }), duration (ms o null para mantenerla abierta), loop, overlap ("replace", "queue", "stack", "ignore"), limit, layers, groups, audio (pistas con id, src, volume, muted, loop, start, end, offset, fadeIn, fadeOut)'
const layerFields = 'name, component, variant (id o { $from, default }), hidden, start, end (ms), x, y, width, height (px del lienzo), fitContent (ajustar al contenido hasta el ancho indicado), justify, align ("start", "center", "end", "stretch"), scale, rotate, opacity (0-1), layouts (ajustes por tamaño de lienzo), props, markers (ms o { after, offset }), motions'
const motionFields = 'name, marker (inicio relativo), channel (pista de componente), elements (cantidad), members (identificadores de objeto por índice), target ("root" o un data-motion del componente), at ("start", "end" o número de paso), delay, duration (ms), ease, spread (ms), spreadFrom, repeat (número o "infinite"), alternate, properties ({ propiedad: [valor, valor | { value, offset, ease }] })'

function find<T extends { id: string }>(rows: T[], id: string, kind: string): T {
  const row = rows.find(row => row.id === id)
  if (!row) throw new Error(`No existe ${kind} "${id}". Disponibles: ${rows.map(row => row.id).join(', ') || 'ninguna'}`)
  return row
}
export const findScene = (document: StageDocument, id: string): Scene => find(document.scenes, id, 'la escena')
export const findLayer = (document: StageDocument, args: Args): Layer => find(findScene(document, args.scene).layers, args.layer, 'la capa')

export function layerControls(document: StageDocument, args: Args, data: Json = {}) {
  const row = findLayer(document, args)
  const controls = variantControls(document.components[row.component]!.controls, variantFor(document.variants, row, data)) ?? {}
  const values = resolveProps(row.props, data, controls)
  return Object.fromEntries(Object.entries(controls).filter(([, control]) => args.object === undefined || control.object === args.object).map(([name, control]) => [
    name, { ...control, value: values[name], ...(row.props && Object.hasOwn(row.props, name) && { override: row.props[name] }) },
  ]))
}

function findMotion(document: StageDocument, args: Args): Motion[] {
  const motions = findLayer(document, args).motions ?? []
  if (!motions[args.index]) throw new Error(`La capa "${args.layer}" tiene ${motions.length} movimientos: no existe el ${args.index}`)
  return motions
}

function merge(target: object, changes: Args) {
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete (target as Args)[key]
    else (target as Args)[key] = value
  }
}

export function insert<T>(rows: T[], row: T, index = rows.length) {
  rows.splice(index, 0, row)
}

function move<T>(rows: T[], row: T, index: number) {
  rows.splice(rows.indexOf(row), 1)
  rows.splice(index, 0, row)
}

const presets = {
  enter: (effect: string, options: Args) => enter(effect as Entrance, options),
  exit: (effect: string, options: Args) => exit(effect as Entrance, options),
  emphasize: (effect: string, options: Args) => emphasize(effect as Emphasis, options),
}

const embedded = /url\(["']?data:[^)]{200,}\)/g
const embeddedAlias = /url\("embedded-\d+"\)/g

function embeddedAliases(css: string) {
  const reserved = new Set(css.match(embeddedAlias) ?? [])
  let count = 0
  return () => {
    let alias: string
    do { alias = `url("embedded-${++count}")` } while (reserved.has(alias))
    return alias
  }
}

/** Embedded fonts and images are long: they are shown as a number that `restoreStyles` understands. */
export const shortenStyles = (css = '') => css.replace(embedded, embeddedAliases(css))

export const restoreStyles = (css: string, previous = '') => {
  const nextAlias = embeddedAliases(previous)
  const files = new Map((previous.match(embedded) ?? []).map(file => [nextAlias(), file]))
  return css.replace(embeddedAlias, alias => files.get(alias) ?? alias)
}

export function free(base: string, used: string[]) {
  const name = base.replace(/-\d+$/, '')
  const taken = new Set(used)
  let id = name
  for (let i = 2; taken.has(id); i++) {
    const suffix = `-${i}`
    id = name.slice(0, maxIdentifierLength - suffix.length) + suffix
  }
  return id
}

export const emptyDocument = (): StageDocument => ({
  version: 1, name: 'Sin título', width: 1920, height: 1080, components: {}, scenes: [{ id: 'main', start: 'load', layers: [] }],
})

export const commands: Record<string, Command> = {
  get_document: {
    description: 'Devuelve el documento abierto. Las fuentes de los componentes se omiten salvo que pidas sources.',
    input: input({ sources: flag('Incluye el código y los recursos incrustados') }), readOnly: true,
  },
  get_component: { description: 'Devuelve el código Vue de un componente y sus controles declarados.', input: input({ id: text('Id del componente') }, 'id'), readOnly: true },
  get_state: { description: 'Devuelve el estado de reproducción, la selección y los errores de las capas.', input: input(), readOnly: true },
  new_document: {
    description: 'Empieza un documento vacío con la escena "main".',
    input: input({ name: text('Nombre'), width: number('Ancho en px'), height: number('Alto en px'), background: text('Color CSS; transparente si se omite') }),
    edit: (_, args) => ({ ...emptyDocument(), ...args }),
  },
  set_document: {
    description: 'Reemplaza el documento completo por un StageDocument versión 1.',
    input: input({ document: object('Documento con version, width, height, components, scenes y, si quieres, name, background, styles, theme y sequence') }, 'document'),
    edit: (_, args) => args.document,
  },
  update_document: {
    description: 'Cambia el lienzo o los estilos comunes. null quita un campo.',
    input: input({ changes: object('name, width, height, background, styles (CSS), theme (configuración de WindRust)') }, 'changes'),
    edit(document, { changes }) {
      if (changes.styles) changes.styles = restoreStyles(changes.styles, document.styles)
      merge(document, changes)
    },
  },
  set_sequence: {
    description: 'Define el orden de diapositivas o capítulos. Una lista vacía elimina la secuencia.',
    input: input({ scenes: { type: 'array', items: { type: 'string' }, description: 'Ids de escenas en orden' }, loop: flag('Vuelve a empezar al terminar') }, 'scenes'),
    edit(document, { scenes, loop }) {
      if (scenes.length) document.sequence = { scenes, ...(loop && { loop }) }
      else delete document.sequence
    },
  },
  set_component: {
    description: 'Crea o reemplaza un componente Vue (SFC). Admite clases de Tailwind, <style scoped>, defineProps y, desde "@remakelive/stage-engine/component", useLayer, useStage y onFrame. Marca con data-motion="nombre" lo que quieras animar.',
    input: input({
      id: text('Id: letra seguida de letras, números, "-" o "_"'), source: text('Código del archivo .vue'),
      controls: object('Mapa de props con type (number, color, option o boolean), default, label, group, object y, según el tipo, min, max, step, unit u options. {} elimina las declaraciones.'),
    }, 'id', 'source'),
    edit(document, { id, source, controls = document.components[id]?.controls }) {
      document.components[id] = { source, ...(controls !== undefined && { controls }) }
    },
  },
  remove_component: {
    description: 'Elimina un componente que ninguna capa usa.', input: input({ id: text('Id del componente') }, 'id'),
    edit(document, { id }) { delete document.components[id] },
  },
  rename_component: {
    description: 'Cambia el id de un componente y de las capas que lo usan.', input: input({ id: text('Id actual'), to: text('Id nuevo') }, 'id', 'to'),
    edit(document, { id, to }) {
      if (!Object.hasOwn(document.components, id)) throw new Error(`No existe el componente "${id}"`)
      if (Object.hasOwn(document.components, to)) throw new Error(`Ya existe el componente "${to}"`)
      document.components = Object.fromEntries(Object.entries(document.components).map(([key, value]) => [key === id ? to : key, value]))
      for (const { layers } of document.scenes) for (const layer of layers) if (layer.component === id) layer.component = to
      for (const item of document.variants ?? []) if (item.component === id) item.component = to
    },
  },
  add_scene: {
    description: 'Añade una escena.',
    input: input({ scene: object(`Escena con id y, si quieres, ${sceneFields}`), index: integer('Posición; al final si se omite') }, 'scene'),
    edit(document, args) { insert(document.scenes, { layers: [], ...args.scene }, args.index) },
  },
  update_scene: {
    description: 'Cambia campos de una escena. null quita un campo. Un id nuevo también se actualiza en la secuencia.',
    input: input({ scene, changes: object(`id, ${sceneFields}`), index: integer('Nueva posición') }, 'scene', 'changes'),
    edit(document, args) {
      const row = findScene(document, args.scene)
      merge(row, args.changes)
      if (document.sequence) document.sequence.scenes = document.sequence.scenes.map(id => (id === args.scene ? row.id : id))
      if (args.index !== undefined) move(document.scenes, row, args.index)
    },
  },
  remove_scene: {
    description: 'Elimina una escena y la quita de la secuencia.', input: input({ scene }, 'scene'),
    edit(document, args) {
      const row = findScene(document, args.scene)
      document.scenes = document.scenes.filter(item => item !== row)
      if (!document.sequence) return
      document.sequence.scenes = document.sequence.scenes.filter(id => id !== row.id)
      if (!document.sequence.scenes.length) delete document.sequence
    },
  },
  duplicate_scene: {
    description: 'Copia una escena con sus capas y la deja a continuación.', input: input({ scene }, 'scene'),
    edit(document, args) {
      const row = findScene(document, args.scene)
      const id = free(row.id, document.scenes.map(item => item.id))
      insert(document.scenes, { ...structuredClone(row), id }, document.scenes.indexOf(row) + 1)
      const order = document.sequence?.scenes
      if (order?.includes(row.id)) insert(order, id, order.lastIndexOf(row.id) + 1)
    },
  },
  duplicate_layer: {
    description: 'Copia una capa y la deja delante, un poco desplazada.', input: input({ scene, layer }, 'scene', 'layer'),
    edit(document, args) {
      const parent = findScene(document, args.scene)
      const { layers } = parent
      const row = findLayer(document, args)
      const group = parent.groups?.find(item => item.layers.includes(row.id))
      const copy = structuredClone(group ? detachGroup(parent, document, group).find(item => item.id === row.id)! : row)
      const offset = copy.width !== undefined || copy.x !== undefined
      copy.id = free(row.id, layers.map(item => item.id))
      if (offset) {
        copy.x = (copy.x ?? 0) + 40
        copy.y = (copy.y ?? 0) + 40
      }
      // Inherited coordinates already follow the base. Move explicit ones only once.
      for (const layout of Object.values(copy.layouts ?? {})) {
        if (!offset && layout.x === undefined && layout.width === undefined) continue
        for (const axis of ['x', 'y'] as const) {
          if (!offset || layout[axis] !== undefined) layout[axis] = (layout[axis] ?? row[axis] ?? 0) + 40
        }
      }
      insert(layers, copy, layers.indexOf(row) + 1)
    },
  },
  add_layer: {
    description: 'Añade una capa a una escena. Las últimas capas quedan delante.',
    input: input({ scene, layer: object(`Capa con id, component y, si quieres, ${layerFields}. Una prop puede ser JSON o { $from: "ruta.del.dato", default }`), index: integer('Posición; delante de todas si se omite') }, 'scene', 'layer'),
    edit(document, args) { insert(findScene(document, args.scene).layers, args.layer, args.index) },
  },
  get_controls: {
    description: 'Devuelve los controles declarados, los valores de la capa y sus enlaces con datos.',
    input: input({ scene, layer, object: controlObject }, 'scene', 'layer'), readOnly: true,
  },
  set_control_default: {
    description: 'Cambia el valor inicial del componente sin tocar su código ni las excepciones de cada capa.',
    input: input({ id: text('Id del componente'), name: text('Propiedad declarada'), value: { description: 'Número, color #RRGGBB, opción o booleano' } }, 'id', 'name', 'value'),
    edit(document, { id, name, value }) {
      const controls = Object.hasOwn(document.components, id) && document.components[id]!.controls
      if (!controls || !Object.hasOwn(controls, name)) throw new Error('No existe el control ' + name)
      const control = controls[name]!
      if (!acceptsControl(control, value)) throw new Error('Valor inválido para ' + name)
      control.default = value
    },
  },
  set_control: {
    description: 'Edita una propiedad declarada o su valor de reserva si está enlazada. null restablece el valor inicial y conserva el enlace.',
    input: input({ scene, layer, object: controlObject, name: text('Propiedad declarada'), value: { description: 'Número, color #RRGGBB, opción, booleano o null' } }, 'scene', 'layer', 'name', 'value'),
    edit(document, args) {
      const row = findLayer(document, args)
      const controls = document.components[row.component]!.controls
      if (!controls || !Object.hasOwn(controls, args.name)) throw new Error('No existe el control ' + args.name)
      if (args.object !== undefined && args.object !== controls[args.name]!.object) throw new Error('El control no pertenece al objeto ' + args.object)
      if (args.value !== null && !acceptsControl(controls[args.name]!, args.value)) throw new Error('Valor inválido para ' + args.name)
      const next = controlOverride(row.props?.[args.name], args.value)
      if (next === null) {
        if (row.props) {
          delete row.props[args.name]
          if (!Object.keys(row.props).length) delete row.props
        }
      } else (row.props ??= {})[args.name] = next
    },
  },
  save_variant: {
    description: 'Guarda los controles actuales como una nueva variante y la usa como base de la capa. Conserva los enlaces.',
    input: input({ scene, layer, id: text('Id único de variante') }, 'scene', 'layer', 'id'),
    edit(document, args) {
      const row = findLayer(document, args)
      const controls = document.components[row.component]!.controls
      if (!controls || !Object.keys(controls).length) throw new Error('El componente no declara controles')
      // Snapshot authored defaults only, never values from a live signal.
      const values: Record<string, string | number | boolean> = {}
      for (const [name, { value }] of Object.entries(layerControls(document, args))) {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') values[name] = value
      }
      const variants = document.variants ??= []
      variants.push({ id: args.id, component: row.component, values })
      if (row.props) {
        for (const key of Object.keys(controls)) if (!isBinding(row.props[key])) delete row.props[key]
        if (!Object.keys(row.props).length) delete row.props
      }
      row.variant = typeof row.variant === 'object' ? { ...row.variant, default: args.id } : args.id
    },
  },
  remove_variant: {
    description: 'Elimina una variante sin referencias fijas. Los enlaces dinámicos usarán su valor de reserva.',
    input: input({ id: text('Id de variante') }, 'id'),
    edit(document, args) {
      const entry = find(document.variants ?? [], args.id, 'la variante')
      document.variants = document.variants!.filter(row => row !== entry)
      if (!document.variants.length) delete document.variants
    },
  },
  group_layers: {
    description: 'Agrupa capas en el orden indicado, sin cambiar su profundidad ni sus tiempos.',
    input: input({ scene, group, layers: { type: 'array', items: layer } }, 'scene', 'layers'),
    edit(document, args) {
      const groups = findScene(document, args.scene).groups ??= []
      groups.push({ id: args.group ?? free('group', groups.map(item => item.id)), layers: args.layers })
    },
  },
  update_group: {
    description: 'Cambia un grupo libre o una pila. local aplica solo en este formato, reset borra esa excepción.',
    input: input({ scene, group, changes: object(groupFields.join(', ')), local: flag('Solo en este formato'), reset: flag('Heredar') }, 'scene', 'group'),
    edit(document, args) {
      const row = find(findScene(document, args.scene).groups ?? [], args.group, 'el grupo')
      const key = layoutKey(document)
      if (args.reset) {
        if (args.changes) throw new Error('Indica changes o reset, solo uno')
        if (row.layouts) {
          delete row.layouts[key]
          if (!Object.keys(row.layouts).length) delete row.layouts
        }
        return
      }
      for (const name of Object.keys(args.changes ?? {})) {
        if (!groupFields.some(field => field === name)) throw new Error('argumentos.changes.' + name)
      }
      const target = args.local ? ((row.layouts ??= {})[key] ??= {}) : row
      merge(target, args.changes ?? {})
    },
  },
  ungroup_layers: {
    description: 'Desagrupa conservando la posición actual y las disposiciones por formato.',
    input: input({ scene, group }, 'scene', 'group'),
    edit(document, args, sizes) {
      const parent = findScene(document, args.scene)
      const row = find(parent.groups ?? [], args.group, 'el grupo')
      const flat = new Map(detachGroup(parent, document, row, sizes).map(item => [item.id, item]))
      parent.layers = parent.layers.map(item => flat.get(item.id) ?? item)
      parent.groups = parent.groups!.filter(item => item !== row)
      if (!parent.groups.length) delete parent.groups
    },
  },
  set_layer_layout: {
    description: 'Activa y edita la disposición de la capa para el tamaño de lienzo actual. Un campo null vuelve a heredar. reset quita el ajuste de este tamaño.',
    input: input({ scene, layer, changes: object(layoutFields.join(', ')), reset: flag('Vuelve a la disposición base') }, 'scene', 'layer'),
    edit(document, args) {
      const row = findLayer(document, args)
      const key = layoutKey(document)
      if (args.reset) {
        if (args.changes) throw new Error('Indica changes o reset, solo uno')
        if (row.layouts) {
          delete row.layouts[key]
          if (!Object.keys(row.layouts).length) delete row.layouts
        }
        return
      }
      const changes = args.changes ?? {}
      for (const field of Object.keys(changes)) {
        if (!layoutFields.some(name => name === field)) throw new Error('argumentos.changes.' + field + ': no es un campo de disposición')
      }
      const layouts = row.layouts ??= {}
      merge(layouts[key] ??= {}, changes)
    },
  },
  update_layer: {
    description: 'Cambia campos de una capa. La geometría usa la disposición local si está activa. null quita un campo. Las props se combinan con las existentes.',
    input: input({ scene, layer, changes: object(`id, ${layerFields}`), index: integer('Nueva posición') }, 'scene', 'layer', 'changes'),
    edit(document, args, sizes) {
      const row = findLayer(document, args)
      const { props, ...changes } = args.changes
      if (props !== null && props !== undefined) checkArgs(props, { type: 'object' }, 'argumentos.changes.props')
      const parent = findScene(document, args.scene)
      const group = parent.groups?.find(item => item.layers.includes(row.id))
      if (group && !Object.hasOwn(changes, 'layouts')) groupEdit(parent, document, row, group, changes, sizes)
      if (changes.component && changes.component !== row.component && !Object.hasOwn(changes, 'variant')) delete row.variant
      if (group && changes.id) group.layers[group.layers.indexOf(row.id)] = changes.id
      // Full layout replacements describe the base and the override map together.
      const local = row.layouts?.[layoutKey(document)]
      if (local && !Object.hasOwn(changes, 'layouts')) {
        for (const key of layoutFields) if (Object.hasOwn(changes, key)) {
          merge(local, { [key]: changes[key] })
          delete changes[key]
        }
      }
      merge(row, changes)
      if (props === null) delete row.props
      else if (props) merge(row.props ??= {}, props)
      if (args.index !== undefined) move(findScene(document, args.scene).layers, row, args.index)
    },
  },
  remove_layer: {
    description: 'Elimina una capa.', input: input({ scene, layer }, 'scene', 'layer'),
    edit(document, args) {
      const row = findLayer(document, args)
      const parent = findScene(document, args.scene)
      parent.layers = parent.layers.filter(item => item !== row)
      if (parent.groups) {
        for (const group of parent.groups) group.layers = group.layers.filter(id => id !== row.id)
        parent.groups = parent.groups.filter(group => group.layers.length)
        if (!parent.groups.length) delete parent.groups
      }
    },
  },
  add_motion: {
    description: `Añade un movimiento a una capa: uno propio en motion, o un efecto con preset. Efectos de enter y exit: ${entranceNames.join(', ')}. Efectos de emphasize: ${emphasisNames.join(', ')}.`,
    input: input({
      scene, layer, index: integer('Posición; al final si se omite'),
      motion: object(motionFields),
      preset: {
        type: 'object', required: ['kind', 'effect'], additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: Object.keys(presets) }, effect: { type: 'string', enum: [...entranceNames, ...emphasisNames] },
          options: object('strength y cualquier campo de motion salvo properties'),
        },
      },
    }, 'scene', 'layer'),
    edit(document, args) {
      if (Boolean(args.motion) === Boolean(args.preset)) throw new Error('Indica motion o preset, solo uno')
      const row = findLayer(document, args)
      if (args.preset) {
        const names: string[] = args.preset.kind === 'emphasize' ? emphasisNames : entranceNames
        if (!names.includes(args.preset.effect)) throw new Error(`"${args.preset.effect}" no es un efecto de ${args.preset.kind}. Disponibles: ${names.join(', ')}`)
      }
      insert(row.motions ??= [], args.motion ?? presets[args.preset.kind as keyof typeof presets](args.preset.effect, args.preset.options ?? {}), args.index)
    },
  },
  update_motion: {
    description: `Cambia campos de un movimiento. null quita un campo. Curvas: ${easings.join(', ')}, cubic-bezier(…), steps(n) y spring(rebote).`,
    input: input({ scene, layer, index: motionIndex, changes: object(motionFields) }, 'scene', 'layer', 'index', 'changes'),
    edit: (document, args) => merge(findMotion(document, args)[args.index]!, args.changes),
  },
  remove_motion: {
    description: 'Elimina un movimiento.', input: input({ scene, layer, index: motionIndex }, 'scene', 'layer', 'index'),
    edit(document, args) { findMotion(document, args).splice(args.index, 1) },
  },
  undo: { description: 'Deshace el último cambio del documento.', input: input() },
  redo: { description: 'Rehace el último cambio deshecho.', input: input() },
  select: {
    description: 'Selecciona en el editor una escena, una capa o un movimiento, para que la persona vea en qué trabajas. Sin scene selecciona el documento.',
    input: input({ scene, layer, motion: motionIndex }),
  },
  play: { description: 'Reproduce o reanuda.', input: input() },
  pause: { description: 'Pausa todo, incluidas las animaciones CSS.', input: input() },
  seek: { description: 'Salta a un instante de la línea de tiempo o, con scene, de esa escena.', input: input({ time: number('ms'), scene }, 'time') },
  preview_scene: {
    description: 'Muestra una escena en pausa con sus entradas terminadas, para editarla o capturarla. Cierra las demás escenas que se abren con señales.',
    input: input({ scene }, 'scene'),
  },
  set_volume: { description: 'Volumen general de 0 a 1; no activa el audio sin un gesto.', input: input({ volume: number('0 a 1') }, 'volume') },
  set_rate: { description: 'Cambia la velocidad. 1 es la normal.', input: input({ rate: number('Mayor que 0') }, 'rate') },
  next: { description: 'Avanza un paso o a la siguiente escena de la secuencia.', input: input() },
  previous: { description: 'Retrocede un paso o a la escena anterior.', input: input() },
  go_to: { description: 'Va a una escena de la secuencia.', input: input({ scene, step: integer('Pasos ya mostrados') }, 'scene') },
  show_scene: { description: 'Abre una escena con sus datos, sin esperar su señal.', input: input({ scene, data }, 'scene') },
  hide_scene: { description: 'Cierra una escena abierta o, sin scene, todas las que no son de la secuencia.', input: input({ scene }) },
  send_signal: {
    description: 'Envía una señal con cualquier nombre. Abre las escenas que la esperan.',
    input: input({ name: text('Nombre de la señal'), data, id: text('Una señal con un id repetido se ignora') }, 'name'),
  },
  export_html: { description: 'Descarga en el navegador un HTML que funciona sin conexión.', input: input() },
  capture: {
    description: 'Devuelve una imagen del lienzo. Sin argumentos captura el instante actual; con scene, esa escena en time. No cambia lo que se ve en la demo.',
    input: input({ scene, time: number('ms dentro de la escena'), step: integer('Pasos ya mostrados'), data, width: integer('Ancho de la imagen; 960 si se omite') }),
    readOnly: true, remote: true,
  },
}

function matches(value: unknown, type: string) {
  if (type === 'integer') return Number.isInteger(value) && (value as number) >= 0
  if (type === 'number') return Number.isFinite(value)
  if (type === 'array') return Array.isArray(value)
  return typeof value === type && value !== null && !Array.isArray(value)
}

export function checkArgs(args: unknown, schema: Schema, path = 'argumentos') {
  if (schema.type && !matches(args, schema.type as string)) throw new Error(`${path}: se esperaba ${schema.type}`)
  if (schema.enum && !schema.enum.includes(args)) throw new Error(`${path}: se esperaba uno de ${schema.enum.join(', ')}`)
  if (schema.items) (args as unknown[]).forEach((item, i) => checkArgs(item, schema.items!, `${path}[${i}]`))
  if (!schema.properties) return
  for (const name of schema.required ?? []) if ((args as Args)[name] === undefined) throw new Error(`${path}: falta "${name}"`)
  for (const [name, value] of Object.entries(args as Args)) {
    if (!Object.hasOwn(schema.properties, name)) throw new Error(`${path}: no existe "${name}". Disponibles: ${Object.keys(schema.properties).join(', ') || 'ninguno'}`)
    if (value !== undefined) checkArgs(value, schema.properties[name]!, `${path}.${name}`)
  }
}

/** Returns the edited and validated document. The original never changes. */
export function editDocument(document: StageDocument, name: string, args: Args = {}, list = commands, sizes?: ContentSizes): StageDocument {
  const command = Object.hasOwn(list, name) ? list[name] : undefined
  if (!command?.edit) throw new Error(`"${name}" no edita el documento`)
  // JSON normally turns non-finite numbers into null, which a patch treats as deletion.
  const values = JSON.parse(JSON.stringify(args, (key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`argumentos.${key}: se esperaba un número finito`)
    return value
  }))
  checkArgs(values, command.input)
  const copy = structuredClone(document)
  return validateDocument(command.edit(copy, values, sizes) ?? copy)
}

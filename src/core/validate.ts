import { markerTimes, motionDelay } from './markers.ts'
import type { Layer, Motion } from './types.ts'
import { parseEasing } from './easing.ts'
import { acceptsControl, isBinding } from './data.ts'
import { groupFields, layoutFields, layoutKey } from './layout.ts'
import type { ComponentSource, PropertyControl, StageDocument } from './types.ts'

type Fields = Record<string, unknown>

export class DocumentError extends Error {
  readonly path: string
  constructor(path: string, message: string) {
    super(`${path}: ${message}`)
    this.name = 'DocumentError'
    this.path = path
  }
}

function fail(path: string, message: string): never {
  throw new DocumentError(path, message)
}

function fields(value: unknown, path: string, allowed?: string[]): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'expected an object')
  if (allowed) for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}.${key}`, 'unknown property')
  return value as Fields
}

function list(value: unknown, path: string): unknown[] {
  return Array.isArray(value) ? value : fail(path, 'expected an array')
}

function text(value: unknown, path: string): string {
  return typeof value === 'string' ? value : fail(path, 'expected a string')
}

export const maxIdentifierLength = 64

function identifier(value: unknown, path: string) {
  if (typeof value !== 'string' || value.length > maxIdentifierLength || !/^[a-z][\w-]*$/i.test(value)) fail(path, 'expected a letter followed by letters, digits, "-" or "_"')
  return value
}

function optional(row: Fields, path: string, names: string[], check: (value: unknown, path: string) => unknown) {
  for (const name of names) if (row[name] !== undefined) check(row[name], `${path}.${name}`)
}

const range = (min: number, max = Infinity) => (value: unknown, path: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(path, max === Infinity ? `expected a number from ${min}` : `expected a number from ${min} to ${max}`)
  }
}
const finite = range(-Number.MAX_VALUE)
const flag = (value: unknown, path: string) => typeof value === 'boolean' || fail(path, 'expected true or false')
const oneOf = (...options: unknown[]) => (value: unknown, path: string) => {
  if (!options.includes(value)) fail(path, `expected one of ${options.join(', ')}`)
}
const count = (value: unknown, path: string) => Number.isInteger(value) && (value as number) > 0 || fail(path, 'expected a positive integer')
const easing = (value: unknown, path: string) => parseEasing(text(value, path)) ?? fail(path, `unknown easing "${value}"`)

function json(value: unknown, path: string, depth = 0): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number') return finite(value, path)
  if (typeof value !== 'object' || depth > 32) fail(path, 'expected a JSON value')
  for (const [key, item] of Object.entries(value)) json(item, `${path}.${key}`, depth + 1)
}

function motion(value: unknown, path: string) {
  const row = fields(value, path, ['name', 'channel', 'elements', 'members', 'marker', 'target', 'at', 'delay', 'duration', 'ease', 'spread', 'spreadFrom', 'repeat', 'alternate', 'properties'])
  optional(row, path, ['target', 'channel', 'marker'], identifier)
  optional(row, path, ['name'], text)
  if (row.elements !== undefined) {
    if (!row.channel) fail(path + '.elements', 'requires a component channel')
    count(row.elements, path + '.elements')
  }
  if (row.members !== undefined) {
    const members = list(row.members, path + '.members')
    if (!row.channel || !row.target || members.length !== (row.elements ?? 1)) fail(path + '.members', 'expected one picker ID per member of a targeted channel')
    members.forEach((id, i) => identifier(id, path + '.members[' + i + ']'))
  }
  if (row.marker && row.at !== undefined && row.at !== 'start') fail(path + '.marker', 'requires a start motion')
  optional(row, path, ['at'], (at, where) => at === 'start' || at === 'end' || count(at, where))
  range(0)(row.duration, `${path}.duration`)
  optional(row, path, ['delay', 'spread'], range(0))
  optional(row, path, ['spreadFrom'], oneOf('first', 'last', 'center'))
  optional(row, path, ['ease'], easing)
  optional(row, path, ['alternate'], flag)
  optional(row, path, ['repeat'], (repeat, where) => repeat === 'infinite' || count(repeat, where))
  if (row.repeat === 'infinite' && (row.at === 'end' || row.duration === 0)) fail(`${path}.repeat`, 'an infinite motion needs a duration and cannot be an exit')
  for (const [name, stops] of Object.entries(fields(row.properties, `${path}.properties`))) {
    const where = `${path}.properties.${name}`
    const rows = list(stops, where)
    if (rows.length < 2) fail(where, 'expected at least two values')
    let last = 0
    rows.forEach((item, i) => {
      const stop = typeof item === 'object' ? fields(item, `${where}[${i}]`, ['value', 'offset', 'ease']) : { value: item }
      if (typeof stop.value !== 'string') finite(stop.value, `${where}[${i}]`)
      optional(stop, `${where}[${i}]`, ['ease'], easing)
      const offset = stop.offset === undefined ? i / (rows.length - 1) : stop.offset
      range(last, 1)(offset, `${where}[${i}].offset`)
      last = offset as number
    })
  }
}

function validateControls(value: unknown, path: string) {
  const attributes = ['type', 'label', 'default', 'group', 'object']
  for (const [name, item] of Object.entries(fields(value, path))) {
    const at = path + '.' + name
    identifier(name, at)
    if (['key', 'ref', 'constructor', 'ref_for', 'ref_key'].includes(name)) fail(at, 'reserved prop name')
    const row = fields(item, at)
    oneOf('number', 'color', 'option', 'boolean')(row.type, at + '.type')
    const extras = row.type === 'number' ? ['min', 'max', 'step', 'unit'] : row.type === 'option' ? ['options'] : []
    fields(item, at, [...attributes, ...extras])
    optional(row, at, ['label', 'group', 'unit'], (value, path) => text(value, path).trim() || fail(path, 'expected non-empty text'))
    if (row.object !== undefined) {
      const id = text(row.object, at + '.object')
      if (!id.trim() || id.length > 256) fail(at + '.object', 'expected a non-empty object ID up to 256 characters')
    }
    if (row.type === 'number') {
      optional(row, at, ['min', 'max', 'step'], finite)
      if (row.min !== undefined && row.max !== undefined && Number(row.min) >= Number(row.max)) fail(at + '.max', 'expected max above min')
      if (Number(row.step) <= 0) fail(at + '.step', 'expected a positive step')
    }
    if (row.type === 'option') {
      const options = list(row.options, at + '.options')
      if (!options.length || options.some(item => typeof item !== 'string' || !item.trim()) || new Set(options).size !== options.length) {
        fail(at + '.options', 'expected distinct, non-empty strings')
      }
    }
    if (!acceptsControl(item as PropertyControl, row.default)) fail(at + '.default', 'invalid default for this control')
  }
}

function layout(row: Fields, path: string) {
  optional(row, path, ['width', 'height', 'scale'], range(0))
  optional(row, path, ['x', 'y', 'stackX', 'stackY', 'rotate'], finite)
  optional(row, path, ['opacity'], range(0, 1))
  optional(row, path, ['fitContent'], flag)
  optional(row, path, ['justify', 'align'], oneOf('start', 'center', 'end', 'stretch'))
}

function formats(row: Fields, path: string, allowed: readonly string[], check: (value: Fields, path: string) => void) {
  if (row.layouts !== undefined) {
    for (const [key, entry] of Object.entries(fields(row.layouts, path + '.layouts'))) {
      const at = path + '.layouts.' + key
      const [width = 0, height = 0] = key.split('x').map(Number)
      if (layoutKey({ width, height }) !== key) fail(at, 'expected a canvas size such as 1080x1920')
      range(1, 16384)(width, at)
      range(1, 16384)(height, at)
      check(fields(entry, at, [...allowed]), at)
    }
  }
}

function groupLayout(row: Fields, path: string) {
  optional(row, path, ['x', 'y', 'rotate'], finite)
  optional(row, path, ['scale'], range(.01, 100))
  optional(row, path, ['padding', 'gap'], range(0))
  optional(row, path, ['anchorX', 'anchorY', 'align'], oneOf('start', 'center', 'end'))
  optional(row, path, ['flow'], oneOf('free', 'row', 'column'))
  optional(row, path, ['reverse'], flag)
}

function validateGroups(value: unknown, path: string, ids: Set<string>) {
  const groups = list(value, path)
  unique(groups, path)
  const members = new Set<string>()
  groups.forEach((entry, i) => {
    const where = path + '[' + i + ']'
    const row = fields(entry, where, ['id', 'layers', 'layouts', ...groupFields])
    groupLayout(row, where)
    formats(row, where, groupFields, groupLayout)
    const layers = list(row.layers, where + '.layers')
    if (!layers.length) fail(where + '.layers', 'empty group')
    layers.forEach((value, j) => {
      const at = where + '.layers[' + j + ']'
      const id = identifier(value, at)
      if (!ids.has(id)) fail(at, 'unknown layer')
      if (members.has(id)) fail(at, 'layer already grouped')
      members.add(id)
    })
  })
}

function variants(value: unknown, components: Fields) {
  const ids = new Map<string, string>()
  if (value === undefined) return ids
  const rows = list(value, 'document.variants')
  unique(rows, 'document.variants')
  rows.forEach((raw, i) => {
    const path = 'document.variants[' + i + ']'
    const row = fields(raw, path, ['id', 'component', 'values'])
    const component = identifier(row.component, path + '.component')
    if (!Object.hasOwn(components, component)) fail(path + '.component', 'unknown component')
    const controls = (components[component] as ComponentSource).controls
    const values = fields(row.values, path + '.values')
    if (!Object.keys(values).length) fail(path + '.values', 'expected at least one control')
    for (const [name, value] of Object.entries(values)) {
      if (!controls || !Object.hasOwn(controls, name) || !acceptsControl(controls[name]!, value)) {
        fail(path + '.values.' + name, 'missing control or invalid value')
      }
    }
    ids.set(row.id as string, component)
  })
  return ids
}

/** Reuse the same checks when only an already validated layer's props change. */
export function validateLayerProps(row: { props?: unknown }, path: string, controls?: ComponentSource['controls']) {
  if (row.props !== undefined) {
    for (const [name, prop] of Object.entries(fields(row.props, `${path}.props`))) {
      const where = `${path}.props.${name}`
      const control = controls && Object.hasOwn(controls, name) && controls[name]
      const binding = isBinding(prop)
      if (binding) {
        fields(prop, where, ['$from', 'default'])
        if (!prop.$from.trim()) fail(where + '.$from', 'empty signal path')
        if (prop.default === undefined) continue
      }
      const value = binding ? prop.default : prop
      if (control) {
        if (!acceptsControl(control, value)) fail(where, 'invalid value for ' + control.type + ' control')
      } else json(value, where)
    }
  }
}

function layer(value: unknown, path: string, components: Fields, presets: Map<string, string>) {
  const row = fields(value, path, ['id', 'name', 'component', 'hidden', 'start', 'end', ...layoutFields, 'layouts', 'props', 'motions', 'markers', 'variant'])
  const component = text(row.component, `${path}.component`)
  if (!Object.hasOwn(components, component)) fail(`${path}.component`, `there is no component "${component}"`)
  if (row.variant !== undefined) {
    const at = path + '.variant'
    let id: unknown = row.variant
    if (typeof id !== 'string') {
      const link = fields(id, at, ['$from', 'default'])
      if (!text(link.$from, at + '.$from').trim()) fail(at + '.$from', 'empty signal path')
      id = link.default
    }
    if (id !== undefined && presets.get(identifier(id, at)) !== component) fail(at, 'unknown variant for this component')
  }
  optional(row, path, ['name'], text)
  optional(row, path, ['hidden'], flag)
  optional(row, path, ['start', 'end'], range(0))
  layout(row, path)
  formats(row, path, layoutFields, layout)
  if (row.end !== undefined && (row.end as number) <= ((row.start as number | undefined) ?? 0)) fail(`${path}.end`, 'must be after the start')
  validateLayerProps(row, path, (components[component] as ComponentSource).controls)
  if (row.markers !== undefined) {
    for (const [id, item] of Object.entries(fields(row.markers, path + '.markers'))) {
      const at = path + '.markers.' + id
      identifier(id, at)
      if (typeof item === 'number') range(0)(item, at)
      else {
        const anchor = fields(item, at, ['after', 'offset'])
        identifier(anchor.after, at + '.after')
        finite(anchor.offset, at + '.offset')
      }
    }
  }
  let times: Map<string, number>
  try { times = markerTimes(row.markers as Layer['markers']) }
  catch (error) { fail(path + '.markers', String(error)) }
  const channels = new Set<string>()
  if (row.motions !== undefined) list(row.motions, path + '.motions').forEach((item, i) => {
    const where = `${path}.motions[${i}]`
    motion(item, where)
    const m = item as Motion
    if (m.marker && !times.has(m.marker)) fail(where + '.marker', 'unknown marker ' + m.marker)
    range(0)(motionDelay(m, times), where + '.delay')
    if (!m.channel) return
    if (channels.has(m.channel)) fail(where + '.channel', 'duplicate component channel')
    channels.add(m.channel)
  })
}

function unique(rows: unknown[], path: string) {
  const ids = new Set<string>()
  rows.forEach((row, i) => {
    const id = identifier(fields(row, `${path}[${i}]`).id, `${path}[${i}].id`)
    if (ids.has(id)) fail(`${path}[${i}].id`, `"${id}" is repeated`)
    ids.add(id)
  })
  return ids
}

/** Checks a document that may come from a file or the network. Throws `DocumentError` with the exact path. */
export function validateDocument(input: unknown): StageDocument {
  const doc = fields(input, 'document', ['version', 'name', 'width', 'height', 'background', 'styles', 'theme', 'components', 'scenes', 'sequence', 'samples', 'variants'])
  if (doc.version !== 1) fail('document.version', 'expected 1')
  optional(doc, 'document', ['name', 'background', 'styles', 'theme'], text)
  range(1, 16384)(doc.width, 'document.width')
  range(1, 16384)(doc.height, 'document.height')
  if (doc.samples !== undefined) list(doc.samples, 'document.samples').forEach((item, i) => {
    const path = `document.samples[${i}]`
    const sample = fields(item, path, ['signal', 'data', 'button'])
    if (!text(sample.signal, `${path}.signal`)) fail(`${path}.signal`, 'cannot be empty')
    optional(sample, path, ['button'], text)
    if (sample.data !== undefined) json(sample.data, `${path}.data`)
  })
  const components = fields(doc.components, 'document.components')
  for (const [id, component] of Object.entries(components)) {
    identifier(id, `document.components.${id}`)
    const row = fields(component, `document.components.${id}`, ['source', 'controls'])
    text(row.source, `document.components.${id}.source`)
    if (row.controls !== undefined) validateControls(row.controls, 'document.components.' + id + '.controls')
  }
  const presets = variants(doc.variants, components)
  const scenes = list(doc.scenes, 'document.scenes')
  const ids = unique(scenes, 'document.scenes')
  const durations = new Map<unknown, unknown>()
  scenes.forEach((value, i) => {
    const path = `document.scenes[${i}]`
    const scene = fields(value, path, ['id', 'name', 'start', 'duration', 'loop', 'overlap', 'limit', 'layers', 'audio', 'groups'])
    optional(scene, path, ['name'], text)
    optional(scene, path, ['loop'], flag)
    optional(scene, path, ['overlap'], oneOf('replace', 'queue', 'stack', 'ignore'))
    optional(scene, path, ['limit'], count)
    if (scene.duration !== null) optional(scene, path, ['duration'], range(16))
    if (scene.loop && scene.duration == null) fail(`${path}.loop`, 'needs a duration')
    if (scene.overlap === 'queue' && (scene.loop || scene.duration == null)) fail(`${path}.overlap`, 'a queue needs a scene that ends on its own')
    if (typeof scene.start === 'object') {
      const start = fields(scene.start, `${path}.start`, ['signal', 'where'])
      if (!text(start.signal, `${path}.start.signal`)) fail(`${path}.start.signal`, 'cannot be empty')
      if (start.where !== undefined) json(fields(start.where, `${path}.start.where`), `${path}.start.where`)
    } else optional(scene, path, ['start'], oneOf('manual', 'load'))
    durations.set(scene.id, scene.duration)
    if (scene.audio !== undefined) {
      const clips = list(scene.audio, `${path}.audio`)
      unique(clips, `${path}.audio`)
      clips.forEach((item, index) => {
        const at = `${path}.audio[${index}]`
        const clip = fields(item, at, ['id', 'name', 'src', 'volume', 'loop', 'muted', 'start', 'end', 'offset', 'fadeIn', 'fadeOut'])
        optional(clip, at, ['name'], text)
        optional(clip, at, ['loop', 'muted'], flag)
        optional(clip, at, ['volume'], range(0, 1))
        optional(clip, at, ['start', 'offset', 'fadeIn', 'fadeOut', 'end'], range(0))
        if (clip.end !== undefined && Number(clip.end) <= Number(clip.start ?? 0)) fail(`${at}.end`, 'expected end after start')
        const src = text(clip.src, `${at}.src`)
        if (src.startsWith('data:audio/')) {
          const comma = src.indexOf(',')
          if (!/^data:audio\/[a-z0-9.+-]+;base64,[a-z0-9+/]+={0,2}$/i.test(src) || (src.length - comma - 1) % 4 !== 0) fail(`${at}.src`, 'expected base64 audio')
        } else {
          if (!src.startsWith('https://') || !URL.canParse(src)) fail(`${at}.src`, 'expected embedded audio or HTTPS')
          const url = new URL(src)
          if (!url.hostname || url.username || url.password) fail(`${at}.src`, 'expected a public audio URL')
        }
      })
    }
    const layers = list(scene.layers, `${path}.layers`)
    const layerIds = unique(layers, `${path}.layers`)
    if (scene.groups !== undefined) validateGroups(scene.groups, path + '.groups', layerIds)
    layers.forEach((item, n) => layer(item, `${path}.layers[${n}]`, components, presets))
  })
  if (doc.sequence !== undefined) {
    const sequence = fields(doc.sequence, 'document.sequence', ['scenes', 'loop'])
    optional(sequence, 'document.sequence', ['loop'], flag)
    list(sequence.scenes, 'document.sequence.scenes').forEach((id, i) => {
      if (!ids.has(id as string)) fail(`document.sequence.scenes[${i}]`, `there is no scene "${id}"`)
    })
  }
  return input as StageDocument
}

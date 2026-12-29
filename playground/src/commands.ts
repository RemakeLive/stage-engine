import { blockNames, catalog, type BlockName } from '../../examples/blocks/catalog.ts'
import type { Block } from '../../examples/blocks/index.ts'
import { boundedTime, pointsOf } from './keyframe-sampling.ts'
import { commands as base, editDocument as edit, findLayer, findScene, free, input, insert, type Args, type Command } from '../../src/control/commands.ts'
import type { ContentSizes } from '../../src/core/layout.ts'
import { layoutScene, type Layer, type StageDocument } from '../../src/index.ts'

export { checkArgs, emptyDocument, findLayer, findScene, restoreStyles, shortenStyles } from '../../src/control/commands.ts'

const signalOf = (id: BlockName) => {
  const row = catalog[id] as { signal?: { name: string } }
  return row.signal ? ` (señal "${row.signal.name}")` : ''
}

/** The studio adds the `design`: this file is also read by Node, which cannot import components. */
function addBlock(document: StageDocument, { block: name, scene, design }: Args) {
  const block = design as Block
  const { width, height } = document
  document.components[name] ??= { source: block.source }
  if (document.components[name]!.source !== block.source) throw new Error(`Ya hay otro componente llamado "${name}"`)
  if (!document.styles?.includes(block.styles)) document.styles = [document.styles, block.styles].filter(Boolean).join('\n')
  // The blocks are drawn for 1920 × 1080.
  const box = block.layer
  const scale = Math.min(1, width / Math.min(1920, box.width + 80), height / Math.min(1080, box.height + 80))
  const full = box.width === 1920 && box.height === 1080
  const layer: Layer = { ...JSON.parse(JSON.stringify(box)), id: name, component: name, name: block.title }
  if (full) Object.assign(layer, { x: 0, y: 0, width, height })
  else {
    layer.x = Math.round((box.x + box.width / 2) / 1920 * width - box.width / 2)
    layer.y = Math.round((box.y + box.height / 2) / 1080 * height - box.height / 2)
    if (scale !== 1) {
      layer.scale = Number(scale.toFixed(3))
    }
    const half = box.width * scale / 2
    const margin = Math.max(0, Math.min(width * 0.04, width / 2 - half))
    layer.x = Math.round(Math.min(Math.max(layer.x + box.width / 2, half + margin), width - half - margin) - box.width / 2)
  }
  if (!block.signal || scene !== undefined) {
    const { layers } = scene === undefined ? document.scenes[0]! : findScene(document, scene)
    layer.id = free(name, layers.map(row => row.id))
    insert(layers, layer, full && !block.signal ? 0 : undefined)
    return
  }
  layer.props = { ...layer.props, ...Object.fromEntries(Object.entries(block.signal.data).map(([key, value]) => [key, { $from: key, default: value }])) }
  document.scenes.push({ id: free(name, document.scenes.map(row => row.id)), name: block.title, start: { signal: block.signal.name }, duration: 5000, overlap: 'queue', layers: [layer] })
}

/** The commands of the library and the blocks of the editor. */
export const commands: Record<string, Command> = {
  ...base,
  set_playback_range: {
    description: 'Repite un tramo en la vista previa de una secuencia finita. Usa milisegundos o {} para volver a la secuencia completa.',
    input: input({ start: { type: 'number' }, end: { type: 'number' } }),
  },
  load_example: { description: 'Abre un ejemplo: engine, impact, music, animation, overlay, presentation, webgl, yoru o nadir.', input: input({ name: { type: 'string', enum: ['engine', 'impact', 'music', 'animation', 'overlay', 'presentation', 'webgl', 'yoru', 'nadir'] } }, 'name') },
  add_block: {
    description: `Añade un bloque ya diseñado y animado, con su componente y su tipografía. Los que responden a una señal crean su propia escena, salvo que indiques scene. ${blockNames.map(id => `${id}: ${catalog[id].title}${signalOf(id)}`).join('; ')}.`,
    input: input({ block: { type: 'string', enum: blockNames }, scene: { type: 'string', description: 'Id de la escena' } }, 'block'),
    edit: addBlock,
  },
  nudge_keyframe: {
    description: 'Desplaza un fotograma una cantidad relativa de milisegundos.',
    input: input({
      scene: { type: 'string' }, layer: { type: 'string' }, index: { type: 'integer', description: 'Movimiento desde 0' },
      key: { type: 'string', description: 'Propiedad' }, point: { type: 'integer', description: 'Fotograma desde 0' },
      delta: { type: 'number', description: 'Desplazamiento en ms' },
    }, 'scene', 'layer', 'index', 'key', 'point', 'delta'),
    edit(document, args) {
      // Resolve relative changes inside the studio queue so auto-repeat never
      // computes several destinations from the same uncommitted offset.
      const motion = findLayer(document, args).motions?.[args.index]
      if (!motion?.duration || !Object.hasOwn(motion.properties, args.key)) throw new Error('No existe una pista con duración para la propiedad')
      const points = pointsOf(motion.properties[args.key]!)
      const index: number = args.point
      const point = points[index]
      if (!point) throw new Error('No existe el fotograma')
      const time = (offset: number) => offset * motion.duration
      const next = boundedTime(points, index, time, time(point.offset) + args.delta)
      if (next === time(point.offset)) return
      point.offset = next / motion.duration
      motion.properties[args.key] = points
    },
  },
  nudge_layer: {
    description: 'Desplaza una capa desde su posición actual en píxeles del lienzo.',
    input: input({
      scene: { type: 'string' }, layer: { type: 'string' },
      axis: { type: 'string', enum: ['x', 'y'] }, delta: { type: 'number' },
    }, 'scene', 'layer', 'axis', 'delta'),
    edit(document, args, sizes) {
      // Resolve the position when this command reaches the front of the queue.
      const scene = layoutScene(findScene(document, args.scene), document, sizes)
      const layer = scene.layers.find(row => row.id === args.layer)
      const axis: 'x' | 'y' = args.axis
      base.update_layer!.edit!(document, { scene: args.scene, layer: args.layer, changes: { [axis]: (layer?.[axis] ?? 0) + args.delta } }, sizes)
    },
  },
}

// Only the editor supplies the design after looking up a block in its catalog.
// Keep this internal field out of the public command schema.
const localCommands = {
  ...commands,
  add_block: {
    ...commands.add_block!,
    input: input({ ...commands.add_block!.input.properties, design: { type: 'object' } }, 'block', 'design'),
  },
}
export const editDocument = (document: StageDocument, name: string, args: Args, sizes?: ContentSizes) => edit(document, name, args, localCommands, sizes)

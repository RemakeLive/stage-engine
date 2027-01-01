import { expect, test } from 'vitest'
import type { Block } from '../../playground/src/examples.ts'

import { shortenStyles, checkArgs, commands, editDocument, emptyDocument } from '../../playground/src/commands.ts'

const blockNames = ['score', 'notice', 'full'] as const
const blocks = Object.fromEntries(blockNames.map(id => [id, {
  title: id, source: '<template>Test</template>', styles: 'a{src:url("data:font/woff2;base64,' + 'a'.repeat(400) + '")}',
  layer: id === 'full' ? { x:0,y:0,width:1920,height:1080 } : { x:100,y:40,width:820,height:240 },
  ...(id === 'notice' && { signal:{ name:'test',data:{value:1} } }),
}])) as Record<typeof blockNames[number],Block>

const base = () => editDocument(editDocument(emptyDocument(), 'set_component', { id: 'title', source: '<template>a</template>' }),
  'add_layer', { scene: 'main', layer: { id: 'title', component: 'title', props: { text: 'a', size: 1 } } })

test('edits copy the document and remove fields with null', () => {
  const before = base()
  const after = editDocument(before, 'update_layer', { scene: 'main', layer: 'title', changes: { x: 10, props: { text: 'b', size: null } } })
  expect(after.scenes[0]!.layers[0]).toEqual({ id: 'title', component: 'title', x: 10, props: { text: 'b' } })
  expect(before.scenes[0]!.layers[0]!.x).toBeUndefined()
  expect(editDocument(after, 'update_layer', { scene: 'main', layer: 'title', changes: { x: null } }).scenes[0]!.layers[0]).not.toHaveProperty('x')
})

test('renaming and removing a scene keeps the sequence valid', () => {
  let document = editDocument(base(), 'add_scene', { scene: { id: 'b' } })
  document = editDocument(document, 'set_sequence', { scenes: ['main', 'b'] })
  document = editDocument(document, 'update_scene', { scene: 'b', changes: { id: 'c' }, index: 0 })
  expect(document.scenes.map(scene => scene.id)).toEqual(['c', 'main'])
  expect(document.sequence!.scenes).toEqual(['main', 'c'])
  document = editDocument(document, 'remove_scene', { scene: 'main' })
  expect(document.sequence!.scenes).toEqual(['c'])
  expect(editDocument(document, 'remove_scene', { scene: 'c' }).sequence).toBeUndefined()
})

test('motions come from a preset or from properties', () => {
  const place = { scene: 'main', layer: 'title' }
  let document = editDocument(base(), 'add_motion', { ...place, preset: { kind: 'enter', effect: 'rise', options: { delay: 100 } } })
  document = editDocument(document, 'add_motion', { ...place, motion: { duration: 100, properties: { color: ['red', 'blue'] } }, index: 0 })
  document = editDocument(document, 'update_motion', { ...place, index: 1, changes: { delay: null } })
  expect(document.scenes[0]!.layers[0]!.motions!.map(motion => [Object.keys(motion.properties), motion.delay])).toEqual([[['color'], undefined], [['y', 'opacity'], undefined]])
  expect(() => editDocument(document, 'add_motion', { ...place, preset: { kind: 'emphasize', effect: 'rise' } })).toThrow('pulse')
  expect(() => editDocument(document, 'remove_motion', { ...place, index: 9 })).toThrow('2 movimientos')
})

test('errors say what is available', () => {
  expect(() => editDocument(base(), 'update_layer', { scene: 'main', layer: 'x', changes: {} })).toThrow('Disponibles: title')
  expect(() => editDocument(base(), 'remove_component', { id: 'title' })).toThrow('scenes[0].layers[0].component')
  expect(() => checkArgs({}, commands.seek!.input)).toThrow('falta "time"')
  expect(() => checkArgs({ time: '1' }, commands.seek!.input)).toThrow('argumentos.time')
  expect(() => checkArgs({ time: 1, x: 1 }, commands.seek!.input)).toThrow('no existe "x"')
})

test('each block layout makes a valid layer in any canvas', () => {
  for (const block of blockNames) for (const [width, height] of [[1920, 1080], [1080, 1920], [640, 360]] as const) {
    const document = editDocument({ ...emptyDocument(), width, height }, 'add_block', { block, design: blocks[block] })
    const scene = document.scenes.at(-1)!
    const layer = scene.layers[0]!
    expect(scene.start).toEqual(blocks[block].signal ? { signal: blocks[block].signal.name } : 'load')
    const half = (layer.width! * (layer.scale ?? 1)) / 2
    const center = layer.x! + layer.width! / 2
    expect(center - half, `${block} ${width}`).toBeGreaterThanOrEqual(-1)
    expect(center + half, `${block} ${width}`).toBeLessThanOrEqual(width + 1)
  }
})

test('embedded fonts survive an edit of the shortened styles', () => {
  const document = editDocument(emptyDocument(), 'add_block', { block: 'score', design: blocks.score })
  const short = shortenStyles(document.styles)
  expect(short.length).toBeLessThan(300)
  expect(editDocument(document, 'update_document', { changes: { styles: `${short}\nb{color:red}` } }).styles).toBe(`${document.styles}\nb{color:red}`)
})

test('copies and renames keep the document valid', () => {
  let document = editDocument(editDocument(base(), 'set_sequence', { scenes: ['main'] }), 'duplicate_scene', { scene: 'main' })
  expect(document.sequence!.scenes).toEqual(['main', 'main-2'])
  document = editDocument(document, 'duplicate_layer', { scene: 'main', layer: 'title' })
  document = editDocument(document, 'rename_component', { id: 'title', to: 'heading' })
  expect(document.scenes.flatMap(scene => scene.layers.map(layer => `${layer.id}:${layer.component}`))).toEqual(['title:heading', 'title-2:heading', 'title:heading'])
})

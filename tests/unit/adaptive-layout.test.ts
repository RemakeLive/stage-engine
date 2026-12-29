import { expect, test } from 'vitest'
import { layoutFor, layoutKey, validateDocument, type StageDocument } from '../../src/index.ts'
import { editDocument } from '../../src/control/index.ts'

const title = { scene: 'main', layer: 'title' }
const base: StageDocument = {
  version: 1, width: 1920, height: 1080,
  components: { Caption: { source: '<template>Title</template>' } },
  scenes: [{ id: 'main', layers: [
    { id: 'title', component: 'Caption', x: 90, width: 400, y: 30, start: 200, end: 5000,
      props: { title: { $from: 'title' } }, motions: [{ duration: 700, properties: { y: [20, 0] } }] },
  ] }],
}
const layer = (doc: StageDocument) => doc.scenes[0]!.layers[0]!
const format = (doc: StageDocument, width: number, height: number) => editDocument(doc, 'update_document', { changes: { width, height } })

test('legacy projects retain absolute coordinates after format changes and a file round trip', () => {
  const square = format(base, 1080, 1080)
  expect(layoutFor(layer(square), square)).toBe(layer(square))
  expect(validateDocument(JSON.parse(JSON.stringify(format(square, 1920, 1080))))).toEqual(base)
})

test('a partial layout inherits shared edits without changing identity, signals or timing', () => {
  let doc = format(base, 1080, 1920)
  doc = editDocument(doc, 'set_layer_layout', { ...title, changes: { x: 0, scale: .8, align: 'center', opacity: 0 } })
  doc = editDocument(doc, 'update_layer', { ...title, changes: { width: 800, props: { color: 'red' } } })
  const layout = layoutFor(layer(doc), doc)
  expect(layout).toMatchObject({ ...layer(base), x: 0, scale: .8, width: 800, align: 'center', opacity: 0,
    props: { title: { $from: 'title' }, color: 'red' } })
  expect(layer(doc)).toMatchObject(layer(base))
  doc = format(doc, 1080, 1080)
  doc = editDocument(doc, 'update_layer', { ...title, changes: { x: 50, y: 65 } })
  doc = editDocument(doc, 'set_layer_layout', { ...title, changes: { rotate: 45 } })
  expect(layoutFor(layer(doc), doc)).toMatchObject({ x: 50, y: 65, width: 400, rotate: 45 })
  doc = format(doc, 1080, 1920)
  expect(layoutFor(layer(doc), doc)).toMatchObject({ x: 0, y: 65, width: 800 })
  doc = editDocument(doc, 'set_layer_layout', { ...title, changes: { x: null } })
  expect(layoutFor(layer(doc), doc)).toMatchObject({ x: 50, y: 65, width: 800 })
  doc = editDocument(doc, 'set_layer_layout', { ...title, reset: true })
  expect(layer(doc).layouts).toEqual({ '1080x1080': { rotate: 45 } })
})

test('a duplicate offsets inherited and local coordinates once, then edits independently', () => {
  let doc = editDocument(base, 'set_layer_layout', { ...title, changes: { x: 200 } })
  doc = editDocument(doc, 'duplicate_layer', title)
  doc = editDocument(doc, 'update_layer', { scene: 'main', layer: 'title-2', changes: { width: 810 } })
  const copy = doc.scenes[0]!.layers[1]!
  expect(layoutFor(copy, doc)).toMatchObject({ x: 240, y: 70, width: 810 })
  expect(layoutFor(layer(doc), doc)).toMatchObject({ x: 200, y: 30, width: 400 })
  expect(layoutFor(copy, { width: 1080, height: 1920 })).toMatchObject({ x: 130, y: 70, width: 400 })
})

test('inactive formats are validated and cannot override timing or component data', () => {
  expect(layoutKey(base)).toBe('1920x1080')
  for (const layouts of [{ portrait: {} }, { '01x1': {} }, { '0x1': {} }, { '1x16385': {} },
    { '100x100': -1 }, { '100x100': { width: -1 } }, { '100x100': { opacity: 2 } }, { '100x100': { props: {} } }]) {
    expect(() => editDocument(base, 'update_layer', { ...title, changes: { layouts } })).toThrow('.layouts.')
  }
  for (const key of ['id', 'component', 'props', 'motions', 'hidden', 'start', 'end', 'layouts']) {
    expect(() => editDocument(base, 'set_layer_layout', { ...title, changes: { [key]: null } })).toThrow('argumentos.changes.' + key)
  }
  expect(() => editDocument(base, 'set_layer_layout', { ...title, changes: {}, reset: true })).toThrow('reset')
  expect(layer(base)).not.toHaveProperty('layouts')
})

import { expect, test } from 'vitest'
import { layoutScene, validateDocument, type StageDocument } from '../../src/index.ts'
import { editDocument as edit } from '../../playground/src/commands.ts'

const doc: StageDocument = {
  version: 1, width: 1920, height: 1080,
  components: { Caption: { source: '<template>Title</template>' } },
  scenes: [{ id: 'main', layers: [
    { id: 'title', component: 'Caption', x: 90, width: 400, y: 30, height: 100, start: 200, end: 5000,
      props: { title: { $from: 'title' } }, motions: [{ duration: 700, properties: { y: [20, 0] } }] },
    { id: 'cta', component: 'Caption', x: 160, width: 100, y: 490, height: 60 },
  ] }],
}
const scene = 'main', group = 'pair', layer = 'title'
const layers = (document: StageDocument) => layoutScene(document.scenes[0]!, document).layers
const grouped = edit(doc, 'group_layers', { scene, group, layers: [layer, 'cta'] })
const portrait = (document: StageDocument) => edit(document, 'update_document', { changes: { width: 1080, height: 1920 } })

test('grouping is neutral and transformed free children stay at their requested canvas positions', () => {
  layers(grouped).forEach((row, i) => expect(row).toMatchObject(doc.scenes[0]!.layers[i]!))
  let state = edit(grouped, 'update_group', { scene, group, changes: { x: 600, scale: .8, rotate: 35 } })
  state = edit(state, 'update_layer', { scene, layer, changes: { x: 104, y: 326, width: 620, rotate: 0, scale: .5 } })
  expect(layers(state)[0]!.x).toBeCloseTo(104)
  expect(layers(state)[0]!.y).toBeCloseTo(326)
  expect(layers(state)[0]).toMatchObject({ rotate: 0, scale: .5 })
  state = edit(state, 'nudge_layer', { scene, layer, axis: 'x', delta: 21 })
  expect(layers(state)[0]!.x).toBeCloseTo(125)
  expect(layers(state)[0]!.y).toBeCloseTo(326)
  const flat = edit(state, 'ungroup_layers', { scene, group })
  expect(flat.scenes[0]!.groups).toBeUndefined()
  expect(layers(flat)).toEqual(layers(state))
})

test('stack order, padding, offsets and anchors resolve at the exact format without reordering layers', () => {
  const row = edit(grouped, 'update_group', { scene, group, changes: { flow: 'row', gap: 20, padding: 10, align: 'center' } })
  expect(layers(row)[1]).toMatchObject({ x: 430, y: 30 })
  const column = edit(portrait(row), 'update_group', { scene, group, local: true, changes: { flow: 'column', anchorX: 'end', reverse: true } })
  expect(layers(column)[0]).toMatchObject({ x: 670, y: 90 })
  expect(layers(column)[1]).toMatchObject({ x: 820, y: 10 })
  const local = edit(column, 'set_layer_layout', { scene, layer, changes: { height: 320 } })
  const moved = edit(local, 'update_layer', { scene, layer, changes: { x: 99, y: 583 } })
  expect(layers(moved)[0]).toMatchObject({ x: 99, y: 583 })
  const wide = edit(moved, 'update_document', { changes: { width: 1920, height: 1080 } })
  expect(layers(wide)[0]).toMatchObject({ x: 10, y: 10, height: 100 })
  const flat = edit(validateDocument(JSON.parse(JSON.stringify(wide))), 'ungroup_layers', { scene, group })
  expect(layers(flat)[0]).toMatchObject({ x: 10, y: 10 })
  expect(layers(portrait(flat))[0]).toMatchObject({ x: 99, y: 583, height: 320 })
  expect(edit(column, 'update_group', { scene, group, reset: true })).toEqual(portrait(row))
})

test('group references follow rename and removal, and duplicate is detached from the flow', () => {
  let state = edit(grouped, 'update_group', { scene, group, changes: { flow: 'column', x: 310, y: 50 } })
  state = edit(state, 'duplicate_layer', { scene, layer })
  expect(layers(state)[1]).toMatchObject({ id: 'title-2', x: 350, y: 90 })
  state = edit(state, 'update_layer', { scene, layer, changes: { id: 'new' } })
  expect(state.scenes[0]!.groups![0]!.layers).toEqual(['new','cta'])
  state = edit(state, 'remove_layer', { scene, layer: 'new' })
  expect(layers(state)[1]).toMatchObject({ x: 310, y: 50 })
  state = edit(state, 'remove_layer', { scene, layer: 'cta' })
  expect(state.scenes[0]!.groups).toBeUndefined()
})

test('group membership, invertibility and inactive formats are validated', () => {
  for (const members of [[], ['missing'], ['title', 'title']]) expect(() => edit(doc, 'group_layers', { scene, layers: members })).toThrow('.groups')
  expect(() => edit(grouped, 'group_layers', { scene, layers: ['title'] })).toThrow('already grouped')
  for (const changes of [{ flow: 'bad' }, { scale: 0 }, { gap: -1 }, { padding: -1 }, { layers: [] }]) {
    expect(() => edit(grouped, 'update_group', { scene, group, changes, local: true })).toThrow()
  }
})

test('intrinsic boxes affect local placement, ungroup and inverse edits without writing measured sizes', () => {
  const row = edit(grouped, 'update_group', { scene, group, changes: { flow: 'row', gap: 10, rotate: 90 } })
  const fitted = edit(row, 'set_layer_layout', { scene, layer, changes: { fitContent: true } })
  const sizes = new Map([[layer, { width: 92.5, height: 21.75 }]])
  const pose = (document: StageDocument) => layoutScene(document.scenes[0]!, document, sizes).layers[1]!
  expect(pose(row).y).toBeCloseTo(430)
  expect(pose(fitted).y).toBeCloseTo(122.5)
  const moved = edit(fitted, 'nudge_layer', { scene, layer: 'cta', axis: 'y', delta: 10 }, sizes)
  expect(pose(moved).y).toBeCloseTo(132.5)
  expect(moved.scenes[0]!.layers[0]!.width).toBe(400)
  expect(pose(edit(moved, 'ungroup_layers', { scene, group }, sizes)).y).toBeCloseTo(132.5)
  expect(() => edit(grouped, 'set_layer_layout', { scene, layer, changes: { fitContent: 'yes' } })).toThrow(/fitContent/)
})

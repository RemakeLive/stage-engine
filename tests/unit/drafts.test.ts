import { expect, test } from 'vitest'
import { mergeComponentDraft, mergeDraft } from '../../playground/src/drafts.ts'

test('independent fields on the same layer merge even when both edits create props', () => {
  const scene = (changes = {}) => ({ scenes: [{ id: 'one', layers: [{ id: 'left', ...changes }, { id: 'right' }] }] })
  const mine = scene({ props: { gap: 12 } })
  const current = scene({ props: { tint: '#008855' }, x: 80 })
  expect(mergeDraft(scene(), mine, current)).toEqual({ document: scene({ props: { tint: '#008855', gap: 12 }, x: 80 }), conflicts: [] })
  expect(mergeDraft(scene({ x: 20 }), mine, current)).toEqual({
    document: scene({ props: { tint: '#008855', gap: 12 } }), conflicts: ['scenes[0].layers[0].x'],
  })
})

test('a conflicting choice affects only its field; structural edits require a decision', () => {
  const saved = { name: 'Initial', width: 10, height: 15 }
  expect(mergeDraft(saved, { ...saved, name: 'Draft' }, { name: 'CLI', width: 15, height: 15 })).toEqual({
    document: { name: 'Draft', width: 15, height: 15 }, conflicts: ['name'],
  })
  expect(mergeDraft({ rows: [1, 2] }, { rows: [2, 1] }, { rows: [1, 3] }).conflicts).toEqual(['rows'])
  const initial = [{ id: 'a' }, { id: 'b' }]
  expect(mergeDraft(initial, initial.toReversed(), [{ id: 'a', name: 'New' }, { id: 'b' }])).toEqual({
    document: [{ id: 'b' }, { id: 'a', name: 'New' }], conflicts: [],
  })
})

test('a CLI reorder keeps the draft attached to the original layer', () => {
  const left = { id: 'left', props: { gap: 8 } }
  const right = { id: 'right', props: { gap: 12 } }
  const edited = { ...left, props: { gap: 24 } }
  const moved = { ...right, x: 80 }
  const base = { layers: [left, right] }
  const draft = { layers: [edited, right] }
  const current = { layers: [moved, left] }
  const expected = { document: { layers: [moved, edited] }, conflicts: [] }
  expect(mergeDraft(base, draft, current)).toEqual(expected)
  expect(mergeDraft(base, current, draft)).toEqual(expected)
})

test('different reorders and duplicate IDs still require a decision', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' }
  expect(mergeDraft([a, b, c], [b, a, c], [a, c, b]).conflicts).toEqual(['document.json'])
  expect(mergeDraft([a, a], [a, { ...a, x: 1 }], [{ ...a, y: 2 }, a]).conflicts).toEqual(['document.json'])
})

test('SFC conflict decisions are scoped to the edited blocks and preserve formatting', () => {
  const base = '<script setup lang="ts">original</script>\r\n<template>A</template><style scoped>red</style>\n'
  const text = base.replace('A', 'B')
  const current = base.replace('red', 'blue')
  const source = text.replace('red', 'blue')
  expect(mergeComponentDraft({ base, text }, current)).toEqual({ source, conflicts: [] })
  expect(mergeComponentDraft({ base, text }, source)).toEqual({ source, conflicts: [] })
  expect(mergeComponentDraft({ base, text }, current.replace('A', 'C'))).toEqual({ source, conflicts: ['template'] })
  expect(mergeComponentDraft({ base, text }, base.replace('scoped', ''))).toBeUndefined()
  for (const file of ['<template><template v-if="ok">A</template></template>', '<style>A</style><style>B</style>',
    '<custom>A</custom>', '<!-- comment --><template>A</template>', '<template>A']) {
    expect(mergeComponentDraft({ base: file, text: file }, file)).toBeUndefined()
  }
})

test('a one-sided change to list membership preserves edits to retained rows', () => {
  const a = { id: 'a', gap: 10 }, b = { id: 'b', gap: 15 }, c = { id: 'c' }
  const edit = { ...a, gap: 24 }
  const expected = { document: [c, edit], conflicts: [] }
  expect(mergeDraft([a, b], [edit, b], [c, a])).toEqual(expected)
  expect(mergeDraft([a, b], [c, a], [edit, b])).toEqual(expected)
  expect(mergeDraft([a, b], [edit, b], [c, { ...a, gap: 32 }])).toEqual({
    document: [c, edit], conflicts: ['[1].gap'],
  })
  // A removed or renamed draft target must not get attached to a new ID.
  expect(mergeDraft([a, b], [edit, b], [b, c]).conflicts).toEqual(['document.json'])
  expect(mergeDraft([a, b], [edit, b, c], [b, a]).conflicts).toEqual(['document.json'])
})

test('matching additions and conflicting removals still merge retained fields by ID', () => {
  const a = { id: 'a', x: 0 }, b = { id: 'b', y: 0 }, c = { id: 'c' }
  const mine = { ...a, x: 1 }, theirs = { ...b, y: 2 }
  expect(mergeDraft([a, b], [mine, b, c], [a, theirs, c])).toEqual({
    document: [mine, theirs, c], conflicts: [],
  })
  expect(mergeDraft([a, b], [mine, b], [theirs])).toEqual({
    document: [mine, theirs], conflicts: ['document.json'],
  })
  expect(mergeDraft([a, b], [mine, b, { ...c, x: 1 }], [a, theirs, { ...c, y: 2 }])).toEqual({
    document: [mine, theirs, { ...c, x: 1 }], conflicts: ['[2]'],
  })
})

import { expect, test } from 'vitest'
import { mergeDraft } from '../../playground/src/drafts.ts'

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
  expect(mergeDraft(initial, initial.toReversed(), [{ id: 'a', name: 'New' }, { id: 'b' }]).conflicts).toEqual(['document.json'])
})

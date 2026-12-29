import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { editDocument, emptyDocument } from '../../src/control/index.ts'

function project() {
  const document = emptyDocument()
  document.components.Title = { source: '<template>Title</template>' }
  document.sequence = { scenes: ['main'] }
  document.scenes[0]!.layers.push({
    id: 'title', x: 75, component: 'Title', props: { text: 'hola' },
    motions: [{ duration: 200, properties: { x: [0, 100] } }, { duration: 300, properties: { y: [0, 10] } }],
  })
  return document
}
const place = { scene: 'main', layer: 'title' }

test('the public control API validates before coercing or deleting anything', () => {
  const doc = project()
  expect(() => editDocument(doc, 'set_sequence', { scenes: {} })).toThrow('argumentos.scenes')
  expect(() => editDocument(doc, 'remove_motion', { ...place, index: 'length' })).toThrow('argumentos.index')
  for (const x of [Infinity, -Infinity, NaN]) {
    expect(() => editDocument(doc, 'update_layer', { ...place, changes: { x } })).toThrow('finito')
    expect(() => editDocument(doc, 'update_layer', { ...place, changes: { props: { text: x } } })).toThrow('finito')
  }
  expect(editDocument(doc, 'set_sequence', { scenes: [] }).sequence).toBeUndefined()
  expect(editDocument(doc, 'update_layer', { ...place, changes: { x: null } }).scenes[0]!.layers[0]!.x).toBeUndefined()
  expect(doc).toEqual(project())
})

test('props patches accept a map or explicit removal, including nested arrays and strings', () => {
  const update = (props: unknown) => editDocument(project(), 'update_layer', { ...place, changes: { props } }).scenes[0]!.layers[0]!
  for (const value of ['abcd', '', false, 0, ['abc', 123]]) expect(() => update(value)).toThrow('changes.props')
  expect(update({ items: [1, 2], text: 'ok' }).props).toEqual({ items: [1, 2], text: 'ok' })
  expect(update(null).props).toBeUndefined()
})

test('invalid CLI patches leave the original file unchanged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stage-patches-'))
  const file = join(dir, 'project.json')
  const original = JSON.stringify(project())
  try {
    await writeFile(file, original)
    for (const props of ['text', ['item', 1]]) {
      const result = spawnSync(process.execPath, [
        '--experimental-strip-types', join(import.meta.dirname, '../../src/cli.ts'), 'edit', file, 'update_layer',
        JSON.stringify({ ...place, changes: { props } }),
      ], { encoding: 'utf8' })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('changes.props')
      expect(await readFile(file, 'utf8')).toBe(original)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('copies with the same truncated prefix skip suffixes already used by other layers', () => {
  const prefix = 'x'.repeat(62)
  const doc = project()
  const layer = doc.scenes[0]!.layers[0]!
  layer.id = prefix + 'ab'
  doc.scenes[0]!.layers.push({ ...layer, id: prefix + '-2' })
  const next = editDocument(doc, 'duplicate_layer', { ...place, layer: layer.id })
  expect(next.scenes[0]!.layers.map(item => item.id)).toEqual([layer.id, prefix + '-3', prefix + '-2'])
})

test.each([62, 63, 64])('copying %i-character IDs keeps unique, valid IDs across suffix widths', size => {
  const id = 'a'.repeat(size)
  let doc = editDocument(project(), 'update_scene', { scene: 'main', changes: { id } })
  doc = editDocument(doc, 'update_layer', { scene: id, layer: 'title', changes: { id } })
  for (let i = 2; i <= 11; i++) {
    doc = editDocument(doc, 'duplicate_layer', { scene: id, layer: id })
    doc = editDocument(doc, 'duplicate_scene', { scene: id })
  }
  const scenes = doc.scenes.map(s => s.id)
  const layers = doc.scenes[0]!.layers.map(l => l.id)
  for (const ids of [scenes, layers]) {
    expect(new Set(ids).size).toBe(11)
    expect(ids[0]).toBe(id)
    expect(ids[1]).toBe('a'.repeat(61) + '-11')
    expect(ids.at(-1)).toBe('a'.repeat(62) + '-2')
  }
  expect(doc.sequence?.scenes).toEqual(scenes)
})

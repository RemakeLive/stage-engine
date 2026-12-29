import { expect, test } from 'vitest'
import animation from '../../examples/animation/document.ts'
import { previewEdit } from '../../playground/src/preview-edits.ts'
import { createNodeCompiler } from '../../src/compiler/node.ts'

test('opening project text and declaration edits match full Vue compilation', async () => {
  const compiler = await createNodeCompiler()
  const original = await compiler.compile(animation)
  const next = structuredClone(animation)
  const station = next.components.station!
  const label = 'Señal "Local" $& 🎙'
  station.source = station.source.replace('RADIO FM', () => label).replace('82px', '95px').replace('900;', '720; color: #f42;')
  next.components.tuner!.source = next.components.tuner!.source.replace('Onda Corta FM', 'Noticias')
  next.components.program!.source = next.components.program!.source.replace('70px', '45px')
  const compiled = await compiler.compile(next)
  for (const [id, { source }] of Object.entries(next.components)) {
    const result = previewEdit(animation.components[id]!.source, source, original.components[id]!)
    expect(result, id).toEqual(compiled.components[id])
  }
  const base = animation.components.station!.source
  for (const value of ['v-bind(ink)', 'red; } body { color: blue', '/*']) {
    expect(previewEdit(base, base.replace('82px', value), original.components.station!)).toBeUndefined()
  }
  for (const edit of ['{{ ink }}', '<b>Radio</b>', 'A &amp; B']) {
    expect(previewEdit(base, base.replace('RADIO FM', edit), original.components.station!)).toBeUndefined()
  }
})

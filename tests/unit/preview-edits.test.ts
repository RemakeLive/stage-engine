import { expect, test } from 'vitest'
import { emptyDocument } from '../../playground/src/commands.ts'
import { previewEdit } from '../../playground/src/preview-edits.ts'
import { createNodeCompiler } from '../../src/compiler/node.ts'

const animation = { ...emptyDocument(), components: {
  station: { source: '<script setup>const frequency = 1</script><template><header>RADIO FM</header><p>{{ frequency }} MHz</p></template><style scoped>header{top:82px;font-weight:900;}</style>' },
  tuner: { source: '<template><h1>Onda Corta FM</h1></template>' },
  program: { source: '<template><p/></template><style scoped>p{top:70px}</style>' },
} }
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
    const result = previewEdit(animation.components[id as keyof typeof animation.components].source, source, original.components[id]!)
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

test('mixed text and Engine static labels stay equivalent to recompilation without changing bindings', async () => {
  const compiler = await createNodeCompiler()
  const animationBundle = await compiler.compile(animation)
  const initial = animation.components.station!.source
  const station = initial.replace('RADIO FM', 'Radio local').replace(' MHz', ' megahercios')
  const edited = structuredClone(animation)
  edited.components.station!.source = station
  expect(previewEdit(initial, station, animationBundle.components.station!)).toEqual((await compiler.compile(edited)).components.station)
  expect(previewEdit(initial, initial.replace('{{ frequency }} MHz', '{{ speed }} kHz'), animationBundle.components.station!)).toBeUndefined()

  const engine = { ...emptyDocument(), components: { Motor: { source: '<template><canvas aria-label="Engine build" /></template><style scoped>canvas { width: 100%; }</style>' } } }
  const original = await compiler.compile(engine)
  const source = engine.components.Motor.source
  const motor = source.replace('aria-label="Engine build"', 'aria-label="Montaje del motor"').replace('width: 100%;', 'width: 94%;')
  const next = structuredClone(engine)
  next.components.Motor.source = motor
  expect(previewEdit(source, motor, original.components.Motor!)).toEqual((await compiler.compile(next)).components.Motor)
  for (const edit of [':aria-label="problem"', 'aria-label="A &amp; B"', 'aria-label="A" role="img"']) {
    expect(previewEdit(source, source.replace('aria-label="Engine build"', edit), original.components.Motor!)).toBeUndefined()
  }
})

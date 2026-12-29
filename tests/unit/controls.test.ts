import { expect, test } from 'vitest'
import { validateDocument, resolveProps, type StageDocument } from '../../src/index.ts'
import { editDocument, layerControls } from '../../src/control/commands.ts'

const controls = {
  speed: { type: 'number', label: 'Speed', min: 0, max: 10, step: 0.25, unit: '×', default: 1 },
  body: { type: 'color', default: '#ffaa00' },
  mode: { type: 'option', options: ['slow', 'fast'], default: 'slow' },
  on: { type: 'boolean', default: true },
} satisfies NonNullable<StageDocument['components'][string]['controls']>
const component = { source: '<template><div>Card</div></template>', controls }
const card = { scene: 'main', layer: 'a' }
const doc: StageDocument = {
  version: 1, width: 800, height: 600, components: { Box: component },
  scenes: [{ id: 'main', layers: [{ id: 'a', component: 'Box' }, { id: 'b', component: 'Box' }] }],
}

test('defaults live on the component and edits belong to one instance', () => {
  const edited = editDocument(doc, 'set_control', { ...card, name: 'on', value: false })
  expect(layerControls(edited, card).on).toMatchObject({ value: false, override: false })
  expect(layerControls(edited, { ...card, layer: 'b' }).on).toEqual({ ...controls.on, value: true })
  expect(editDocument(edited, 'set_control', { ...card, name: 'on', value: null })).toEqual(doc)
  expect(editDocument(doc, 'set_component', { id: 'Box', source: '<template>New</template>' }).components.Box!.controls).toEqual(controls)
  expect(resolveProps({ raw: ['untouched'], flag: false }, {})).toEqual({ raw: ['untouched'], flag: false })
})

test('a signal wins over the typed fallback, and reset preserves its path', () => {
  const linked = editDocument(doc, 'update_layer', { ...card, changes: { props: { speed: { $from: 'driver.rpm' } } } })
  const changed = editDocument(linked, 'set_control', { ...card, name: 'speed', value: 1.25 })
  expect(layerControls(changed, card, { driver: { rpm: 2 } }).speed).toMatchObject({
    value: 2, override: { $from: 'driver.rpm', default: 1.25 },
  })
  for (const rpm of [-1, 'bad', 12, null]) expect(layerControls(changed, card, { driver: { rpm } }).speed!.value).toBe(1.25)
  const reset = editDocument(changed, 'set_control', { ...card, name: 'speed', value: null })
  expect(reset).toEqual(linked)
  expect(layerControls(reset, card).speed!.value).toBe(1)
  expect(() => editDocument(reset, 'set_control', { ...card, name: 'speed', value: { $from: 'other' } })).toThrow()
})

test('the schema, authored overrides and linked fallbacks all validate before an edit is accepted', () => {
  for (const speed of [
    { ...controls.speed, min: 11 }, { ...controls.speed, step: 0 }, { ...controls.speed, default: 1.3 },
    { ...controls.speed, default: Infinity }, { ...controls.speed, arbitrary: 'ignored' },
    { type: 'option', options: ['a', 'a'], default: 'a' }, { type: 'option', options: [], default: 'a' },
    { type: 'option', options: ['a'], default: 'b' }, { type: 'color', default: '#xyz' },
    { type: 'boolean', default: 1 }, { type: 'script', default: true },
  ]) {
    expect(() => validateDocument({ ...doc, components: { Box: { ...component, controls: { speed } } } })).toThrow('document.components.Box.controls.speed')
  }
  for (const [name, value] of Object.entries({ speed: 1.3, body: 'rgb(1,2,3)', mode: 'unknown', on: 'true' })) {
    for (const override of [value, { $from: 'signal', default: value }]) {
      expect(() => editDocument(doc, 'update_layer', { ...card, changes: { props: { [name]: override } } })).toThrow('props.' + name)
    }
  }
})

test('object filters preserve layer overrides, reject mismatched writes and reset only the targeted part', () => {
  const document = editDocument(doc, 'set_component', {
    id: 'Box', source: component.source, controls: {
      ...controls, speed: { ...controls.speed, object: 'rotor' }, body: { ...controls.body, object: 'shell' },
    },
  })
  const rotor = { ...card, object: 'rotor' }
  const edited = editDocument(document, 'set_control', { ...rotor, name: 'speed', value: 1.5 })
  expect(Object.keys(layerControls(edited, rotor))).toEqual(['speed'])
  expect(layerControls(edited, rotor).speed).toMatchObject({ object: 'rotor', override: 1.5 })
  expect(layerControls(edited, { ...rotor, layer: 'b' }).speed!.value).toBe(1)
  expect(layerControls(edited, card).speed!.value).toBe(1.5)
  expect(editDocument(edited, 'set_control', { ...rotor, name: 'speed', value: null })).toEqual(document)
  for (const name of ['body', 'on']) {
    expect(() => editDocument(edited, 'set_control', { ...rotor, name, value: null })).toThrow('rotor')
  }
  for (const object of ['', ' ', 123, 'x'.repeat(257)]) {
    expect(() => editDocument(document, 'set_component', {
      id: 'Box', source: component.source, controls: { speed: { ...controls.speed, object } },
    })).toThrow('controls.speed.object')
  }
})

test('editing a shared default leaves source, linked fallbacks and layer overrides intact', () => {
  const one = editDocument(doc, 'update_layer', { ...card, changes: { props: { speed: 4, on: { $from: 'ready' } } } })
  const speed = editDocument(one, 'set_control_default', { id: 'Box', name: 'speed', value: 2.5 })
  const next = editDocument(speed, 'set_control_default', { id: 'Box', name: 'on', value: false })
  expect(next.components.Box!.source).toEqual(component.source)
  expect(next.scenes).toEqual(one.scenes)
  expect(layerControls(next, card).speed?.value).toBe(4)
  expect(layerControls(next, card).on?.value).toBe(false)
  expect(layerControls(next, card, { ready: true }).on?.value).toBe(true)
  expect(layerControls(next, { ...card, layer: 'b' }).speed?.value).toBe(2.5)
  for (const name of ['speed', 'absent']) expect(() => editDocument(next, 'set_control_default', { id: 'Box', name, value: -1 })).toThrow()
})

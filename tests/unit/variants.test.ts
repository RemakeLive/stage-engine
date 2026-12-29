import { expect, test } from 'vitest'
import { editDocument as edit, layerControls } from '../../src/control/commands.ts'
import { validateDocument, type StageDocument } from '../../src/index.ts'

const target = { scene: 'main', layer: 'first' }
const layer = 'second'
const doc: StageDocument = {
  version: 1, width: 800, height: 600,
  components: {
    Card: { source: '<template>Card</template>', controls: {
      amount: { type: 'number', min: 0, max: 10, default: 1 }, accent: { type: 'boolean', default: false },
    } },
    Other: { source: '<template>Other</template>' },
  },
  scenes: [{ id: 'main', layers: [
    { id: 'first', component: 'Card', props: { amount: 5, accent: { $from: 'active', default: true }, text: 'Hola' } },
    { id: 'second', component: 'Card', props: { amount: 6, text: 'Hello' } },
  ] }],
}
const saved = edit(doc, 'save_variant', { ...target, id: 'red' })

test('typed snapshots preserve links, undeclared props, local overrides and independent instances', () => {
  expect(saved.variants).toEqual([{ id: 'red', component: 'Card', values: { amount: 5, accent: true } }])
  expect(saved.scenes[0]!.layers[0]!.props).toEqual({ accent: { $from: 'active', default: true }, text: 'Hola' })
  expect(layerControls(saved, target, { active: false }).accent!.value).toBe(false)
  expect(layerControls(saved, { ...target, layer }).accent!.value).toBe(false)
  const linked = edit(saved, 'update_layer', { ...target, layer, changes: { variant: { $from: 'view.theme' } } })
  const args = { ...target, layer }
  const data = { view: { theme: 'red' } }
  expect(layerControls(linked, args, data).amount!.value).toBe(6)
  const inherited = edit(linked, 'set_control', { ...args, name: 'amount', value: null })
  expect(layerControls(inherited, args, data).amount!.value).toBe(5)
  expect(layerControls(inherited, args, { view: { theme: 'unknown' } }).amount!.value).toBe(1)
  const renamed = edit(inherited, 'rename_component', { id: 'Card', to: 'Label' })
  expect(layerControls(renamed, args, data).amount!.value).toBe(5)
  expect(renamed.variants![0]!.component).toBe('Label')
  expect(validateDocument(JSON.parse(JSON.stringify(renamed)))).toEqual(renamed)
})

test('unknown references, collisions, invalid controls and cross-component fallbacks are rejected', () => {
  expect(() => edit(saved, 'save_variant', { ...target, id: 'red' })).toThrow('repeated')
  expect(() => edit(saved, 'remove_variant', { id: 'red' })).toThrow('.variant')
  for (const values of [{}, { amount: 30 }, { unknown: true }, { amount: { $from: 'active' } }]) {
    expect(() => validateDocument({ ...saved, variants: [{ id: 'red', component: 'Card', values }] })).toThrow('.values')
  }
  for (const changes of [{ variant: 'missing' }, { variant: { $from: '' } }, { variant: { $from: 'x', default: 'missing' } },
    { component: 'Other', variant: 'red' }]) {
    expect(() => edit(saved, 'update_layer', { ...target, changes })).toThrow('.variant')
  }
  const unlinked = edit(saved, 'update_layer', { ...target, changes: { component: 'Other' } })
  expect(edit(unlinked, 'remove_variant', { id: 'red' }).variants).toBeUndefined()
})

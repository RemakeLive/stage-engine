import type { ComponentSource, ComponentVariant, Json, Layer } from './types.ts'
import { readPath } from './data.ts'

/** A signal can choose an authored ID, never inject prop values or choose another component. */
export function variantFor(variants: ComponentVariant[] | undefined, layer: Layer, data: Json) {
  const choice = layer.variant
  if (!choice || !variants) return
  const find = (id: unknown) => typeof id === 'string' ? variants.find(row => row.component === layer.component && row.id === id) : undefined
  return typeof choice === 'string' ? find(choice) : find(readPath(data, choice.$from)) ?? find(choice.default)
}

/** Resolve once for each mounted layer. Normal props, links and their own fallbacks keep priority. */
export function variantControls(controls: ComponentSource['controls'], preset?: ComponentVariant) {
  if (!controls || !preset) return controls
  const result = { ...controls }
  for (const [name, value] of Object.entries(preset.values)) {
    const control = controls[name]
    if (control) result[name] = { ...control, default: value } as typeof control
  }
  return result
}

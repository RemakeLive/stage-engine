import type { StageDocument } from '@remakelive/stage-engine'
import { validateDocument } from '../../../src/core/validate.ts'
import adapter from './Characters.vue?raw'
import { authoringProject } from './scene-authoring.ts'

import { catalogDocument } from './catalog-document.ts'

export function fromCatalog(value: unknown, duration: number, title: string, format?: 'models-v2', credits?: unknown, layerName?: string) {
  return openProject(catalogDocument(value, duration, title, adapter, format, credits, layerName))
}

// Legacy Stage Assets downloads carry attribution outside the core schema.
// Keep those notices on JSON round trips, never pass them to the player.
function documentWithCredits(input: unknown) {
  const { credits, ...data } = input as Record<string, unknown>
  return { doc: validateDocument(data), credits }
}

export function openProject(input: unknown) {
  const { doc, credits } = documentWithCredits(input)
  if (
    Object.keys(doc.components).length !== 1 ||
    doc.components.Characters?.source !== adapter ||
    doc.theme ||
    doc.styles ||
    doc.scenes.length !== 1 ||
    doc.scenes[0]!.layers.length !== 1
  ) {
    throw Error('Incompatible scene')
  }
  if (credits !== undefined) Object.assign(doc, { credits })
  return authoringProject(doc)
}

export async function standalone(project: StageDocument, lang: string) {
  const [{ exportHtml }, { default: program }] = await Promise.all([
    import('../../../src/export.ts'),
    import('./player.generated.ts'),
  ])
  const { components, theme, ...document } = documentWithCredits(project).doc
  return exportHtml({ version: 1, document, ...program }, { lang })
}

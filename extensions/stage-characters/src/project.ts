import type { StageDocument } from '@remakelive/stage-engine'
import { validateDocument } from '../../../src/core/validate.ts'
import adapter from './Characters.vue?raw'
import { authoringProject } from './scene-authoring.ts'

// Only the editor supplies executable code. Neither modules nor Vue source
// are part of the catalog protocol. Accept one bounded, self-contained scene.
export function fromCatalog(value: unknown, duration: number, title: string) {
  const data = value as Record<string, unknown>
  const props = data?.props as Record<string, unknown>
  if (
    data?.version !== 1 ||
    data.duration !== duration ||
    !Number.isSafeInteger(duration) ||
    duration < 16 ||
    duration > 3600000 ||
    typeof data.name !== 'string' ||
    !Object.keys(data).every((key) =>
      ['version', 'name', 'width', 'height', 'background', 'duration', 'props'].includes(key),
    ) ||
    typeof data.background !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(data.background) ||
    !Array.isArray(props?.actors) ||
    props.actors.length ||
    !Array.isArray(props.objects) ||
    !props.objects.length ||
    !Object.keys(props).every((key) =>
      ['actors', 'shots', 'objects', 'lighting', 'atmosphere', 'atmosphereKeys', 'captions'].includes(key),
    ) ||
    ![data.width, data.height].every((n) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= 4096)
  ) {
    throw Error('Unsupported scene')
  }
  return openProject({
    version: 1,
    name: title,
    width: data.width,
    height: data.height,
    background: data.background,
    components: { Characters: { source: adapter } },
    scenes: [
      {
        id: 'main',
        start: 'load',
        loop: true,
        duration,
        layers: [
          { id: 'characters', component: 'Characters', props: { ...props, background: data.background } },
        ],
      },
    ],
  })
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

import { expect, test } from 'vitest'
import { fromCatalog, openProject } from '../src/project.ts'

const props = {
  actors: [],
  objects: [{ id: 'cube', kind: 'box', position: [0, 0, 0] }],
  shots: [{ at: 0, from: [0, 0, 4], to: [0, 0, 0] }],
}
const data = {
  version: 1,
  width: 640,
  height: 360,
  background: '#ffffff',
  name: 'Box',
  duration: 4000,
  props,
}

test('turn plain scene data into an editable project using the local adapter', () => {
  const { document } = fromCatalog(data, 4000, 'La caja')
  expect(document.name).toBe('La caja')
  expect(document.components.Characters!.source).toContain('createShow')
  const credits = { author: 'Stage Assets' }
  const saved = JSON.parse(JSON.stringify({ ...document, credits }))
  expect(openProject(saved).document).toEqual(saved)
  saved.components.Characters.source = '<script>throw 0</script>'
  expect(() => openProject(saved)).toThrow()
})

test('fail closed on remote modules, shader packs, mismatched duration or invalid embedded data', () => {
  for (const patch of [
    { version: 2 },
    { duration: 1 },
    { width: 9000 },
    { components: {} },
    { modules: {} },
    { props: { ...props, shaderPack: {} } },
    { props: { ...props, actors: [{}] } },
    { props: { ...props, objects: [] } },
    {
      props: {
        ...props,
        objects: [{ ...props.objects[0], kind: 'model', glb: 'https://invalid.example/file.glb' }],
      },
    },
    { props: { ...props, shots: [{ ...props.shots[0], at: 4100 }] } },
  ]) {
    expect(() => fromCatalog({ ...data, ...patch }, 4000, 'Box')).toThrow()
  }
})

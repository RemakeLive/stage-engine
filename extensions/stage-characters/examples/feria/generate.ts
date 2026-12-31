import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { animate, dances, type Recipe } from './motion.ts'
import type { SceneObject } from '../../src/rig/compositor.ts'
type Layout = SceneObject & { asset?: string }
const read = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, name + '.json'), 'utf8'))
function cards() {
  const tiles: SceneObject[] = []
  for (const [i, tint] of ['#d84633', '#1c9994', '#f0a020', '#93549a'].entries()) {
    const parent = 'card-' + i
    const tile = (
      label: string,
      position: SceneObject['position'],
      scale: SceneObject['position'],
      color: string,
    ) => {
      const id = parent + '-' + label
      tiles.push({
        id,
        name: id,
        kind: 'box',
        position,
        scale,
        rotation: [0, 0, 0],
        color,
        parent,
        ...(label === 'sun' ? { material: { emissive: color, emissiveIntensity: 0.6 } } : {}),
      })
    }
    tile('paper', [0, 0, 0], [0.98, 0.035, 1.33], '#ffebae')
    tile('sky', [0, 0.022, -0.09], [0.886, 0.02, 0.99], ['#ef9642', '#74c7db', '#50396f', '#2464a9'][i]!)
    tile('sun', [0.22 * (-1) ** i, 0.04, -0.358], [0.215, 0.016, 0.215], '#ffad25')
    tile('grass', [0, 0.048, 0.289], [0.89, 0.02, 0.235], '#12867c')
    tile('tower', [0, 0.06, 0.056], [0.45, 0.02, 0.41], '#ffebae')
    tile('door', [0, 0.085, 0.155], [0.1, 0.02, 0.196], '#3a2731')
    for (let j = 0; j < 4; j++)
      tile('roof' + j, [0, 0.079, -0.13 - 0.056 * j], [0.63 - 0.15 * j, 0.02, 0.059], tint)
    for (let j = 0; j <= i; j++)
      tile('dot' + j, [-0.31 + 0.16 * j, 0.03, 0.525], [0.112, 0.02, 0.064], tint)
  }
  return tiles
}

export function model(row: Layout, catalog: string): SceneObject {
  const { asset, ...item } = row
  if (!asset) return item
  if (!/^[a-z][a-z0-9-]*$/.test(asset)) throw Error('Invalid catalog id')
  const base = join(catalog, 'voxel-' + asset)
  if (asset === 'cottage' || asset === 'lodge') {
    const { glb, ...plan } = JSON.parse(readFileSync(base + '.stage-voxels.json', 'utf8'))
    if (
      plan.id !== 'voxel-' + asset ||
      plan.kind !== 'stage-voxel-composition' ||
      !glb ||
      !plan.pieces?.length
    )
      throw Error('Invalid composition ' + asset)
    const index = Number(item.id.split('-').at(-1))
    if (!Number.isInteger(index) || index < 0) throw Error('Invalid house order')
    return { ...item, glb, voxel: { plan, start: 10000 + index * 320, duration: 3600 } }
  }
  return { ...item, glb: readFileSync(base + '.glb').toString('base64') }
}

// Templates store geometry in local coordinates. The same motion recipes drive
// the entire cast and every building, independently of the asset catalog.
export function buildScene(source: string) {
  const doc = read('scene')
  doc.components = { Characters: { source } }
  const props = doc.scenes[0].layers[0].props
  for (const [i, actor] of props.actors.entries()) Object.assign(actor.clips, dances(i))
  const group = (name: string) => (read(name) as Recipe[]).map(animate)
  const mill = group('mill')
  const fair = ['market', 'forge', 'plaza', 'lights', 'finale'].flatMap(group)
  return { doc, props, mill, fair }
}

export function generate(catalog: string) {
  const source = readFileSync(new URL('../../src/Characters.vue', import.meta.url), 'utf8')
  const { doc, props, mill, fair } = buildScene(source)
  const layout = (read('layout') as Layout[]).map((row) => model(row, catalog))
  const objects = [...layout, ...cards(), ...mill, ...fair]
  if (objects.length > 2048 || new Set(objects.map((o) => o.id)).size !== objects.length)
    throw Error('Invalid scene layout')
  props.objects = objects
  return doc
}
if (import.meta.main) {
  const [catalog, out] = process.argv.slice(2)
  if (!catalog || !out) throw Error('Usage: bun generate.ts CATALOG OUTPUT.stage.json')
  const scene = generate(catalog)
  writeFileSync(out, JSON.stringify(scene) + '\n')
  const props = scene.scenes[0].layers[0].props
  console.log(out, props.objects.length, 'objects', props.shots.length, 'camera keys')
}

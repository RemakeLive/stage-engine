import { expect, test } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { buildScene, generate, model } from '../examples/feria/generate.ts'
import { animate, dances, drop } from '../examples/feria/motion.ts'
import { sampleObject } from '../src/rig/compositor.ts'
import { authoringProject } from '../src/scene-authoring.ts'

test('the same landing can be sampled out of order and in local coordinates', () => {
  const block = animate({
    id: 'block',
    kind: 'box',
    position: [2, 3, 4],
    rotation: [0, 90, 0],
    scale: [1, 2, 3],
    drop: [2000],
  })
  expect(sampleObject(block, 2000).position).toEqual([2, 3, 4])
  expect(sampleObject(block, 1818).scale).toEqual([0.74, 1.48, 3 * 0.74])
  expect(sampleObject(block, 2043).position[1]).toBeCloseTo(3.045)
  expect(sampleObject(block, 2096).position).toEqual([2, 3, 4])
  expect(drop(block, 1000).map((k) => k.at)).toEqual([0, 818, 915, 1000, 1043, 1096])
})
test('the cast uses independent poses on the 20-frame grid', () => {
  const lead = dances(0),
    neighbor = dances(1)
  expect(lead['tres-golpes'].duration).toBe(2500)
  expect(lead['gran-final'].keys.filter((_, i) => i % 7 === 0).map((k) => k.at)).toEqual([
    0, 833, 1667, 2500, 3333, 4167,
  ])
  expect(lead['tres-golpes'].keys[2]!.pose).not.toEqual(neighbor['tres-golpes'].keys[2]!.pose)
  const fresh = dances(0)
  lead['gran-final'].keys[0]!.pose.move[0] = 10
  expect(fresh['gran-final'].keys[0]!.pose.move[0]).toBe(0)
})
test('the local recipe produces an editable 46 second Stage scene without catalog dependencies', () => {
  const source = readFileSync(new URL('../src/Characters.vue', import.meta.url), 'utf8')
  const { doc, props, mill, fair } = buildScene(source)
  props.objects = [...mill, ...fair]
  const project = authoringProject(doc)
  expect(project.scene.duration).toBe(46000)
  expect(project.props.objects).toHaveLength(1379)
  expect(project.props.shots).toHaveLength(69)
  expect(project.props.actors).toHaveLength(5)
  expect(project.scene.audio).toBeUndefined()
  expect(project.props.objects?.filter((o) => o.keys?.length === 6)).toHaveLength(658)
  expect(() =>
    model({ id: 'bad', kind: 'model', position: [0, 0, 0], asset: '../escape' }, '.'),
  ).toThrow('Invalid catalog')
})

test('catalog assets travel with the generated project and incomplete captures fail before encoding', () => {
  const folder = mkdtempSync(join(tmpdir(), 'stage-fair-'))
  const base = new URL('../examples/feria/', import.meta.url)
  const fixture = (name: string) => JSON.parse(readFileSync(new URL(name, base), 'utf8'))
  const { voxel, glb } = fixture('cottage.stage.json').scenes[0].layers[0].props.objects[0]
  try {
    // Reuse the tiny checked-in plan for each asset instead of downloading a catalog.
    for (const { asset } of fixture('layout.json')) {
      if (!asset) continue
      const id = 'voxel-' + asset
      if (asset === 'lodge' || asset === 'cottage') {
        writeFileSync(join(folder, id + '.stage-voxels.json'), JSON.stringify({ ...voxel.plan, id, glb }))
      } else writeFileSync(join(folder, id + '.glb'), Buffer.from(glb, 'base64'))
    }
    const doc = generate(folder)
    const objects = doc.scenes[0].layers[0].props.objects
    expect(objects).toHaveLength(1831)
    const houses = objects.filter((o: { voxel?: unknown }) => o.voxel)
    expect(houses).toHaveLength(6)
    expect(houses[0].glb).toBe(glb)
    expect(houses[0].voxel.plan.pieces).toHaveLength(199)
    expect(houses[5].voxel.start).toBe(11600)
    const source = join(folder, 'scene.json')
    writeFileSync(source, JSON.stringify(doc))
    const run = spawnSync(process.execPath, [
      fileURLToPath(new URL('encode.mjs', base)), source, folder, join(folder, 'video.mp4'),
    ], { encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain(join(folder, '0000.png'))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

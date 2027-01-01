import { expect, test, vi } from 'vitest'
import * as T from 'three'
import { createShow, type createWorld, type SceneObject } from '../src/rig/scene.ts'

test('camera-only draws reuse the sun map until a caster or the light changes', async () => {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight()
  const camera = new T.PerspectiveCamera()
  scene.add(sun, new T.HemisphereLight())
  const updates: boolean[] = []
  const world = {
    scene, sun, camera, renderer: {}, dispose: vi.fn(),
    render() {
      const shadow = sun.shadow
      updates.push(shadow.autoUpdate || shadow.needsUpdate)
      shadow.map ??= new T.WebGLRenderTarget(16, 16)
      shadow.needsUpdate = false
    },
  } as unknown as ReturnType<typeof createWorld>
  const group: SceneObject = { id: 'group', kind: 'group', position: [0, 0, 0] }
  const box: SceneObject = { id: 'box', kind: 'box', parent: group.id, position: [0, 0, 0] }
  const objects = [group, box]
  const show = await createShow({} as HTMLCanvasElement, { actors: [], objects, shots: [] }, world)
  function draw(x: number, expected: boolean) {
    show.draw(x, { from: [x, 2, 5], to: [0, 0, 0], fov: 45 })
    expect(updates.at(-1)).toBe(expected)
  }
  draw(0, true)
  draw(1, false)
  group.position[0] = 2
  draw(2, true)
  draw(1, false)
  box.material = { opacity: 0.5 }
  draw(3, true)
  group.visible = false
  draw(4, true)
  draw(5, false)
  group.visible = true
  draw(6, true)
  sun.position.x = 5
  draw(7, true)
  sun.shadow.camera.left = -10
  sun.shadow.camera.updateProjectionMatrix()
  draw(8, true)
  box.keys = [0, 10].map(at => ({ at, position: [at, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }))
  draw(9, true)
  draw(5, true)
  draw(5, false)
  objects.pop()
  draw(4, true)
  draw(3, false)
  show.dispose()
  sun.shadow.dispose()
})

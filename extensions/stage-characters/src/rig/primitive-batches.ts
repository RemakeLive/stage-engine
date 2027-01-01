import { Box3, BoxGeometry, DoubleSide, FrontSide, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, PlaneGeometry } from 'three'
import type { SceneObject } from './compositor.ts'

// Keep imported GLBs and voxel instances out of the author's selection table.
const ids = new WeakMap<Object3D, string[]>()
export function instanceId(node: Object3D, index?: number) {
  return index === undefined ? undefined : ids.get(node)?.[index]
}

export function instanceBounds(node: Object3D, id: string) {
  const i = ids.get(node)?.indexOf(id) ?? -1
  if (i < 0 || !(node instanceof InstancedMesh)) return
  const matrix = new Matrix4()
  node.getMatrixAt(i, matrix)
  if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
  return new Box3().copy(node.geometry.boundingBox!).applyMatrix4(matrix.premultiply(node.matrixWorld))
}

type Batch = InstancedMesh<BoxGeometry | PlaneGeometry, MeshStandardMaterial>
function release(mesh: Batch) {
  mesh.removeFromParent()
  ids.delete(mesh)
  mesh.dispose()
  mesh.geometry.dispose()
  mesh.material.dispose()
}

// Batch only static, visible, opaque root primitives with matching surfaces.
// Moving a primitive into a group or giving it keys restores its individual node.
export function primitiveBatches(group: Object3D) {
  const active = new Map<string, Batch>()
  const tmp = new Object3D()
  function partition(items: SceneObject[]) {
    if (items.length < 512 && !active.size) return items
    const separate: SceneObject[] = []
    const rows = new Map<string, SceneObject[]>()
    for (const item of items) {
      if (items.length < 512 || item.parent || item.physics?.body === 'dynamic' || item.keys?.length || item.visible === false ||
          (item.kind !== 'box' && item.kind !== 'plane') || (item.material?.opacity ?? 1) !== 1 ||
          item.scale?.some(v => v <= 0) || item.animation || item.voxel) {
        separate.push(item)
        continue
      }
      const m = item.material
      const key = [item.kind, item.color, m?.roughness, m?.metalness, m?.emissive, m?.emissiveIntensity].join('|')
      let list = rows.get(key)
      if (!list) rows.set(key, list = [])
      list.push(item)
    }
    for (const [key, mesh] of active) {
      const count = rows.get(key)?.length ?? 0
      if (count < 32 || count > mesh.instanceMatrix.count) {
        release(mesh)
        active.delete(key)
      }
    }
    for (const [key, list] of rows) {
      if (list.length < 32) { separate.push(...list); continue }
      let mesh = active.get(key)
      if (!mesh) {
        const item = list[0]!, plane = item.kind === 'plane'
        const { roughness = .6, metalness = 0, emissive = '#000000', emissiveIntensity = 0 } = item.material ?? {}
        const material = new MeshStandardMaterial({ color: item.color ?? '#d6c7ad',
          roughness, metalness, emissive, emissiveIntensity, side: plane ? DoubleSide : FrontSide })
        mesh = new InstancedMesh(plane ? new PlaneGeometry() : new BoxGeometry(), material, list.length)
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
        ids.set(mesh, [])
        active.set(key, mesh)
      }
      let dirty = mesh.count !== list.length
      const order = ids.get(mesh)!
      order.length = mesh.count = list.length
      const data = mesh.instanceMatrix.array
      for (let i = 0; i < list.length; i++) {
        const item = list[i]!
        order[i] = item.id
        tmp.position.fromArray(item.position)
        if (item.scale) tmp.scale.fromArray(item.scale)
        else tmp.scale.setScalar(1)
        const r = item.rotation, deg = Math.PI / 180
        tmp.rotation.set((r?.[0] ?? 0) * deg, (r?.[1] ?? 0) * deg, (r?.[2] ?? 0) * deg)
        tmp.updateMatrix()
        for (let j = 0; j < 16; j++) {
          const value = Math.fround(tmp.matrix.elements[j]!)
          if (data[i * 16 + j] !== value) { data[i * 16 + j] = value; dirty = true }
        }
      }
      if (dirty) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.boundingBox = mesh.boundingSphere = null
      }
    }
    return separate
  }
  return { partition, dispose() { active.forEach(release); active.clear() } }
}

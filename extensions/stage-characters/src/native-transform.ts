import { revealPose } from './rig/reveal.ts'
import { Euler, MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { sampleObject, type ObjectTransform, type SceneObject } from './rig/compositor.ts'
import type { Vec3 } from './rig/pose.ts'

const orientation = ([x, y, z]: Vec3) => new Quaternion().setFromEuler(
  new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z)),
)

// Three's canonical Euler angles can introduce a 360° jump into an animation
// track. Pick the closest equivalent XYZ angles to the previous drag sample.
function continuousAngles(q: Quaternion, previous: Vec3): Vec3 {
  // Euler.setFromQuaternion collapses Z near (but not at) the pole. Use
  // both cosine terms so small rotations there still round-trip exactly.
  const m = new Matrix4().makeRotationFromQuaternion(q).elements
  const cosine = Math.hypot(m[0], m[4])
  const y = MathUtils.radToDeg(Math.atan2(m[8], cosine))
  const nearest = (values: Vec3) => values.map((v, i) => v + 360 * Math.round((previous[i]! - v) / 360)) as Vec3
  if (cosine < 1e-8) {
    const combined = MathUtils.radToDeg(Math.atan2(m[6], m[5]))
    return nearest([combined - Math.sign(y) * previous[2], y, previous[2]])
  }
  const x = MathUtils.radToDeg(Math.atan2(-m[9], m[10]))
  const z = MathUtils.radToDeg(Math.atan2(-m[4], m[0]))
  const a = nearest([x, y, z])
  const b = nearest([x + 180, 180 - y, z + 180])
  const cost = (v: Vec3) => v.reduce((sum, n, i) => sum + (previous[i]! - n) ** 2, 0)
  return cost(a) <= cost(b) ? a : b
}

/**
 * TransformControls operates on an unparented proxy. Convert positions through
 * the full sampled parent matrix (including shear). For the orientation axes,
 * compose rotations only. Decomposing a sheared world matrix as TRS would drift
 * under rotated, non-uniformly scaled groups. Scale stays in object space.
 */
export function gizmoFrame(objects: SceneObject[], index: number, time: number) {
  const item = objects[index]
  if (!item || item.visible === false) return
  const sample = sampleObject(item, time)
  const shown = revealPose(sample, item.reveal, time)
  if (!shown) return
  const parentMatrix = new Matrix4()
  const parentRotation = new Quaternion()
  if (item.parent) {
    const byId = new Map(objects.map(o => [o.id, o]))
    let id: string | undefined = item.parent
    while (id) {
      const parent = byId.get(id)
      if (parent?.kind !== 'group' || parent.visible === false) return
      byId.delete(id)
      const pose = revealPose(sampleObject(parent, time), parent.reveal, time)
      if (!pose) return
      const q = orientation(pose.rotation)
      parentMatrix.premultiply(new Matrix4().compose(new Vector3(...pose.position), q, new Vector3(...pose.scale)))
      parentRotation.premultiply(q)
      id = parent.parent
    }
  }
  const determinant = parentMatrix.determinant()
  if (!Number.isFinite(determinant) || determinant <= 0) return
  const position = new Vector3(...shown.position).applyMatrix4(parentMatrix)
  const quaternion = parentRotation.clone().multiply(orientation(sample.rotation)).normalize()
  const inverse = parentMatrix.invert()
  const inverseRotation = parentRotation.invert()
  return {
    sample,
    position,
    quaternion,
    read(proxy: Object3D, mode: 'translate' | 'rotate' | 'scale', previous = sample): ObjectTransform | undefined {
      // Copy the untouched channels verbatim, including authored multi-turn rotations.
      const next = { ...sample }
      if (mode === 'translate') {
        const authored = proxy.position.clone().applyMatrix4(inverse)
        if (shown !== sample) authored.sub(new Vector3(...shown.position)).add(new Vector3(...sample.position))
        next.position = authored.toArray()
      } else if (mode === 'rotate') {
        const local = inverseRotation.clone().multiply(proxy.quaternion).normalize()
        next.rotation = continuousAngles(local, previous.rotation)
      } else {
        next.scale = proxy.scale.toArray().map((n, i) => MathUtils.clamp(n, Math.min(.001, sample.scale[i]!), 1000)) as Vec3
      }
      const values = [...next.position, ...next.rotation, ...next.scale]
      if (values.every(n => Number.isFinite(n) && Math.abs(n) <= 1e6)) return next
    },
  }
}

export function changedTransform(a: ObjectTransform, b: ObjectTransform) {
  return (['position', 'rotation', 'scale'] as const).some(key =>
    a[key].some((n, i) => Math.abs(n - b[key][i]!) > 1e-8))
}

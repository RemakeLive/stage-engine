import * as THREE from 'three'
import { chains, clampJoint, joints, limbs, parents, toAngles, type Frame, type Joint, type Limb, type Vec3 } from './pose.ts'

/** Places of the joints at rest, in the character's own space: feet on y = 0, facing +Z, right hand on -X. */
export type RestJoints = Partial<Record<Joint, Vec3>>

/** Pose axes face -Z and the scene faces +Z: half a turn around Y. It is its own inverse. */
export const turn = (q: THREE.Quaternion) => new THREE.Quaternion(-q.x, q.y, -q.z, q.w)

const DOWN = new THREE.Vector3(0, -1, 0)
const near = 1e-6

/** Points a one-piece limb at where the hand or foot of a jointed one would be. */
function straighten(upper: THREE.Quaternion, lower: THREE.Quaternion) {
  const reach = DOWN.clone().add(DOWN.clone().applyQuaternion(lower))
  return reach.lengthSq() < near ? upper.clone() : upper.clone().multiply(new THREE.Quaternion().setFromUnitVectors(DOWN, reach.normalize()))
}

/** The bones shared by every character. Minecraft skins are weighted to them and Roblox rigs copy them. */
export class Skeleton {
  readonly object = new THREE.Group()
  readonly bones: Partial<Record<Joint, THREE.Bone>> = {}
  /** The ends of the limbs: fingertips and soles, or the end of a one-piece limb. */
  readonly tips = {} as Record<Limb, THREE.Object3D>
  readonly hip: number

  constructor(rest: RestJoints, tips: Record<Limb, Vec3>) {
    this.hip = rest.root![1]
    for (const joint of joints) {
      const place = rest[joint]
      if (!place) continue
      const bone = this.bones[joint] = new THREE.Bone()
      bone.name = joint
      const parent = parents[joint]
      const from = parent ? rest[parent]! : [0, 0, 0]
      bone.position.set(place[0] - from[0]!, place[1] - from[1]!, place[2] - from[2]!)
      ;(parent ? this.bones[parent]! : this.object).add(bone)
    }
    for (const limb of limbs) {
      const joint = this.end(limb), from = rest[joint]!, tip = this.tips[limb] = new THREE.Object3D()
      tip.position.set(tips[limb][0] - from[0], tips[limb][1] - from[1], tips[limb][2] - from[2])
      this.bones[joint]!.add(tip)
    }
    this.object.updateMatrixWorld(true)
  }

  has(joint: Joint) { return !!this.bones[joint] }
  jointed(limb: Limb) { return this.has(chains[limb].lower) }
  end(limb: Limb): Joint { return this.jointed(limb) ? chains[limb].end : limb }
  /** What IK moves: the wrist or ankle of a jointed limb, the tip of a one-piece limb. */
  handle(limb: Limb): THREE.Object3D { return this.jointed(limb) ? this.bones[chains[limb].end]! : this.tips[limb] }

  rotation(joint: Joint) { return turn(this.bones[joint]!.quaternion) }
  angles(joint: Joint) { return toAngles(this.rotation(joint), joint) }
  setRotation(joint: Joint, q: THREE.Quaternion) { this.bones[joint]!.quaternion.copy(turn(q)) }

  /** Place of a bone or tip in the character's own space. */
  place(target: THREE.Object3D) {
    this.object.updateWorldMatrix(true, true)
    return this.object.worldToLocal(target.getWorldPosition(new THREE.Vector3()))
  }

  pose(frame: Frame) {
    const root = this.bones.root!
    root.position.set(frame.move[0], this.hip, frame.move[2])
    for (const joint of joints) if (this.has(joint)) this.setRotation(joint, frame.rotations[joint])
    for (const limb of limbs) if (!this.jointed(limb)) this.setRotation(limb, straighten(frame.rotations[limb], frame.rotations[chains[limb].lower]))
  }

  /**
   * Exact two-bone IK in the character's own space. The bend starts from the current pose and turns by the shortest
   * arc, so the result depends only on that pose and the target. Returns the distance that remains.
   */
  reach(limb: Limb, target: THREE.Vector3, { swivel = 0, clamp = false } = {}) {
    const upper = this.bones[limb]!, { lower, end, bend } = chains[limb]
    const parent = upper.parent!
    this.object.updateWorldMatrix(true, true)
    const goal = parent.worldToLocal(this.object.localToWorld(target.clone())).sub(upper.position)
    const hinge = this.bones[lower], tip = this.bones[end]
    const foot = tip && limb.startsWith('leg') ? tip.getWorldQuaternion(new THREE.Quaternion()) : undefined
    let offset = this.tips[limb].position.clone()
    if (hinge && tip) {
      const a = hinge.position, b = tip.position
      const cosine = a.y * b.y + a.z * b.z, sine = a.z * b.y - a.y * b.z, size = Math.hypot(cosine, sine)
      const wanted = (goal.lengthSq() - a.lengthSq() - b.lengthSq()) / 2 - a.x * b.x
      const angle = Math.acos(Math.min(1, Math.max(-1, wanted / size)))
      // The scene bends opposite to the pose axes.
      let value = Math.atan2(sine, cosine) - bend * angle
      if (clamp) value = -clampJoint(lower, [-value, 0, 0])[0]
      hinge.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), value)
      offset = b.clone().applyQuaternion(hinge.quaternion).add(a)
    }
    if (goal.lengthSq() > near && offset.lengthSq() > near) {
      const direction = goal.clone().normalize()
      const current = offset.applyQuaternion(upper.quaternion).normalize()
      upper.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(current, direction))
      if (swivel) upper.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(direction, swivel))
      if (clamp) upper.quaternion.copy(turn(new THREE.Quaternion().setFromEuler(new THREE.Euler(...clampJoint(limb, this.angles(limb)), 'YXZ'))))
    }
    // A planted sole keeps its direction while the leg bends above it.
    if (foot) tip!.quaternion.copy(tip!.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(foot))
    return this.place(this.handle(limb)).distanceTo(target)
  }
}

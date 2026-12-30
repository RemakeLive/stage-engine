import * as THREE from 'three'
import { createRig } from 'blockrig'
import { chains, limbs, type Joint, type Limb, type Vec3 } from './pose.ts'
import { Skeleton, turn, type RestJoints } from './skeleton.ts'

export interface RobloxBody {
  rig?: 'R15' | 'R6'
  shape?: 'classic' | 'slender' | 'buff' | 'tall' | 'child'
  colors?: { skin?: string; shirt?: string; pants?: string }
}
type Clothing = { shirt?: HTMLImageElement; pants?: HTMLImageElement }

const r15: Partial<Record<Joint, string>> = {
  torso: 'UpperTorso', head: 'Neck', armR: 'RightUpperArm', foreR: 'RightLowerArm', handR: 'RightHand', armL: 'LeftUpperArm', foreL: 'LeftLowerArm', handL: 'LeftHand',
  legR: 'RightUpperLeg', shinR: 'RightLowerLeg', footR: 'RightFoot', legL: 'LeftUpperLeg', shinL: 'LeftLowerLeg', footL: 'LeftFoot',
}
const r6: Partial<Record<Joint, string>> = { torso: 'Torso', head: 'Neck', armR: 'Right Arm', armL: 'Left Arm', legR: 'Right Leg', legL: 'Left Leg' }

function face() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const draw = canvas.getContext('2d')!
  draw.fillStyle = draw.strokeStyle = '#16181d'
  for (const x of [88, 168]) { draw.beginPath(); draw.ellipse(x, 104, 13, 24, 0, 0, 7); draw.fill() }
  draw.lineWidth = 11; draw.lineCap = 'round'
  draw.beginPath(); draw.arc(128, 128, 52, .45, Math.PI - .45); draw.stroke()
  return canvas
}

/** A BlockRig character driven by the shared bones. */
export function roblox({ rig: rigType = 'R15', shape = 'classic', colors = {} }: RobloxBody = {}, clothing: Clothing = {}) {
  const { skin = '#e8b98f', shirt = '#2f6f73', pants = '#33415c' } = colors
  const single = rigType === 'R6'
  const rig = createRig({
    outline: 0, rigType, ...(!single && { shape }), body: { skin, shirt, pants, shoes: '#202431' },
    ...((clothing.shirt || clothing.pants) && { clothing }),
  } as Parameters<typeof createRig>[0])
  if (typeof document !== 'undefined') rig.setFace(face())
  rig.setShadows(true, true)
  rig.object.updateMatrixWorld(true)
  const names = single ? r6 : r15
  const parts = Object.values(rig.parts).filter(item => (item as THREE.Mesh).isMesh) as THREE.Mesh[]
  const at = (joint: Joint) => rig.jointPosition(names[joint]!, new THREE.Vector3()).toArray() as Vec3
  const hip = at('legR')[1]
  const rest: RestJoints = { root: [0, hip, 0] }
  for (const joint of Object.keys(names) as Joint[]) rest[joint] = at(joint)
  // The whole R6 torso turns around the hips. Its own joint is in the middle of the block.
  if (single) rest.torso = [0, hip, 0]
  const tips = Object.fromEntries(limbs.map(limb => {
    const mesh = rig.parts[names[single ? limb : chains[limb].end]!] as THREE.Mesh
    const box = new THREE.Box3().setFromObject(mesh), center = box.getCenter(new THREE.Vector3())
    return [limb, [center.x, box.min.y, limb.startsWith('leg') ? at(limb)[2] : center.z]]
  })) as Record<Limb, Vec3>
  const skeleton = new Skeleton(rest, tips)
  const pivot = new THREE.Group()
  rig.object.position.y -= hip
  pivot.add(rig.object)

  function follow() {
    const { root, torso } = skeleton.bones
    pivot.position.copy(root!.position)
    pivot.quaternion.copy(root!.quaternion)
    rig.resetPose()
    if (!single) {
      for (const joint of Object.keys(names) as Joint[]) rig.setJointQuat(names[joint]!, skeleton.rotation(joint))
      return
    }
    const lean = turn(torso!.quaternion), back = lean.clone().invert(), up = new THREE.Vector3(0, 1, 0)
    const shift = up.clone().applyQuaternion(lean).sub(up)
    rig.setJointQuat('Torso', lean)
    rig.setJointOffset('Torso', shift.x, shift.y, shift.z)
    for (const joint of ['head', 'armR', 'armL'] as const) rig.setJointQuat(names[joint]!, skeleton.rotation(joint))
    for (const [joint, side] of [['legR', 1], ['legL', -1]] as const) {
      const from = new THREE.Vector3(side, 0, 0), move = from.clone().applyQuaternion(back).sub(from)
      rig.setJointOffset(names[joint]!, move.x, move.y, move.z)
      rig.setJointQuat(names[joint]!, skeleton.rotation(joint).premultiply(back))
    }
  }
  return { rig, skeleton, object: pivot, parts, names, follow, dispose() { rig.dispose() } }
}

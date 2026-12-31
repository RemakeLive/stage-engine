import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import { bake, sample, sampleClip, samplePreset, type Clip } from '../src/rig/clip.ts'
import { minecraftBody } from '../src/rig/minecraft.ts'
import { limbs, mirror, toAngles, toFrame, toQuaternion, type Joint } from '../src/rig/pose.ts'
import { presets, type PresetName } from '../src/rig/presets.ts'
import { roblox } from '../src/rig/roblox.ts'

const bodies = {
  'Minecraft': () => minecraftBody().skeleton, 'Minecraft slim': () => minecraftBody({ slim: true }).skeleton, 'Minecraft one-piece limbs': () => minecraftBody({ bend: false }).skeleton,
  'R15': () => roblox().skeleton, 'R15 child': () => roblox({ shape: 'child' }).skeleton, 'R15 buff': () => roblox({ shape: 'buff' }).skeleton, 'R6': () => roblox({ rig: 'R6' }).skeleton,
}

describe.each(Object.entries(bodies))('%s', (_, create) => {
  test('IK puts every hand and foot on a place the limb can reach', () => {
    const skeleton = create()
    if (!skeleton.jointed('armR')) return
    for (const name of Object.keys(presets) as PresetName[]) for (const at of [.1, .45, .8]) {
      const frame = samplePreset(name, presets[name].duration * at), joint = (item: Joint) => toAngles(frame.rotations[item], item)
      // An elbow turned sideways can reach slightly farther than a hinge, because its bones are not in line.
      for (const elbow of ['foreR', 'foreL'] as const) frame.rotations[elbow] = toQuaternion([joint(elbow)[0], 0, 0])
      skeleton.pose(frame)
      const targets = limbs.map(limb => skeleton.place(skeleton.handle(limb)))
      skeleton.pose(toFrame({ joints: { root: joint('root'), torso: joint('torso') } }))
      limbs.forEach((limb, i) => expect(skeleton.reach(limb, targets[i]!), `${name} ${limb}`).toBeLessThan(1e-4))
    }
  })

  test('a place out of reach stretches the limb toward it', () => {
    const skeleton = create()
    const target = new THREE.Vector3(-30, 4, 10)
    skeleton.reach('armR', target)
    const from = skeleton.place(skeleton.bones.armR!), to = skeleton.place(skeleton.handle('armR'))
    expect(to.sub(from).normalize().dot(target.clone().sub(from).normalize())).toBeCloseTo(1, 5)
  })

  test('a planted foot keeps its place and its direction when the hips go down', () => {
    const skeleton = create()
    if (!skeleton.jointed('legR')) return
    const before = skeleton.place(skeleton.bones.footR!)
    skeleton.bones.root!.position.y -= .7
    skeleton.reach('legR', before)
    expect(skeleton.place(skeleton.bones.footR!).distanceTo(before)).toBeLessThan(1e-4)
    expect(skeleton.angles('shinR')[0]).toBeLessThan(-.3)
    expect(skeleton.bones.footR!.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion())).toBeLessThan(1e-4)
  })
})

test.each(['R15', 'R6'] as const)('%s meshes follow the shared bones', type => {
  const body = roblox({ rig: type })
  for (const name of ['run', 'sword', 'flip', 'dance'] as const) {
    body.skeleton.pose(samplePreset(name, presets[name].duration * .4))
    body.follow()
    body.object.updateMatrixWorld(true)
    for (const [joint, part] of Object.entries(body.names) as Array<[Joint, string]>) {
      if (type === 'R6' && joint === 'torso') continue
      const place = body.rig.jointPosition(part, new THREE.Vector3())
      expect(place.distanceTo(body.skeleton.place(body.skeleton.bones[joint]!)), `${name} ${joint}`).toBeLessThan(1e-3)
    }
  }
})

test('Minecraft weights add up to one and the elbow moves only the forearm', () => {
  const { skeleton, base } = minecraftBody()
  const arm = base[2]!, { position, skinWeight } = arm.geometry.attributes
  for (let i = 0; i < skinWeight!.count; i++) expect(skinWeight!.getX(i) + skinWeight!.getY(i)).toBeCloseTo(1, 5)
  const read = () => { skeleton.object.updateMatrixWorld(true); return Array.from({ length: position!.count }, (_, i) => arm.getVertexPosition(i, new THREE.Vector3())) }
  const before = read()
  skeleton.setRotation('foreR', toQuaternion([1.5, 0, 0]))
  const after = read()
  before.forEach((point, i) => {
    const moved = point.distanceTo(after[i]!)
    if (point.y > 19.6 * 5 / 32) expect(moved).toBeLessThan(1e-6)
    if (point.y < 15 * 5 / 32) expect(moved).toBeGreaterThan(.2)
  })
})

test('clips give the same pose in any order and close their loop', () => {
  const clip: Clip = { duration: 1000, loop: true, keys: [{ at: 0, pose: {} }, { at: 400, pose: { joints: { armR: [1, 0, .5] }, move: [0, .5, 0] } }] }
  const pose = (at: number) => JSON.stringify(sampleClip(clip, at))
  const forward = [0, 137, 400, 733, 999].map(pose)
  expect([999, 733, 400, 137, 0].map(pose).reverse()).toEqual(forward)
  expect(pose(1000)).toBe(pose(0))
  expect(sampleClip(clip, 999.9).rotations.armR.angleTo(sampleClip(clip, 0).rotations.armR)).toBeLessThan(.001)
})

test('a pin holds only between two keys that have it', () => {
  const clip: Clip = { duration: 1000, keys: [{ at: 0, pose: { pins: { legR: [0, 0, 0] } } }, { at: 500, pose: { pins: { legR: [1, 0, 0] } } }, { at: 1000, pose: {} }] }
  expect(sampleClip(clip, 250).pins.legR![0]).toBeCloseTo(.5)
  expect(sampleClip(clip, 750).pins.legR).toBeUndefined()
})

test('a baked preset keeps its poses at the keys', () => {
  for (const name of Object.keys(presets) as PresetName[]) {
    const clip = bake(name)
    for (const key of clip.keys.slice(0, -1)) expect(sampleClip(clip, key.at).rotations.armR.angleTo(samplePreset(name, key.at).rotations.armR), name).toBeLessThan(.02)
  }
  expect(() => sample('missing', 0)).toThrow('missing')
})

test('angles past 90° come back as they were set', () => {
  for (const [joint, value] of [['foreR', [2.5, 0, 0]], ['shinL', [-2.5, 0, 0]], ['armR', [3, .1, .2]], ['legR', [2, 0, .1]]] as const) {
    toAngles(toQuaternion([...value]), joint).forEach((angle, axis) => expect(angle, joint).toBeCloseTo(value[axis]!, 5))
  }
})

test('mirroring twice gives the pose back', () => {
  const pose = { joints: { armR: [1, .2, .3], head: [0, .4, 0] }, move: [.5, 0, 0], pins: { legL: [1, 0, 2] } } as const
  expect(mirror(mirror(structuredClone(pose) as never))).toEqual(pose)
})

test('a one-piece arm waves without crossing the head', () => {
  const inside = (arm: THREE.Mesh, head: THREE.Mesh) => {
    for (const mesh of [arm, head]) mesh.geometry.computeBoundingBox()
    const box = head.geometry.boundingBox!.clone(), { min, max } = arm.geometry.boundingBox!
    box.expandByVector(box.getSize(new THREE.Vector3()).multiplyScalar(-.08))
    const toHead = head.matrixWorld.clone().invert().multiply(arm.matrixWorld)
    for (let x = 0; x <= 4; x++) for (let y = 0; y <= 8; y++) for (let z = 0; z <= 4; z++) {
      if (box.containsPoint(new THREE.Vector3(x / 4, y / 8, z / 4).multiply(max.clone().sub(min)).add(min).applyMatrix4(toHead))) return true
    }
    return false
  }
  const body = roblox({ rig: 'R6' })
  for (let i = 0; i < 20; i++) {
    body.skeleton.pose(samplePreset('wave', 40 * i))
    body.follow()
    body.object.updateMatrixWorld(true)
    expect(inside(body.rig.parts['Right Arm'] as THREE.Mesh, body.rig.parts.Head as THREE.Mesh), `${40 * i} ms`).toBe(false)
  }
})

test('village story light, blocks and chapters are sampled at absolute times', async () => {
  const { villageCaption, villageState, villageDuration } = await import('../src/rig/village.ts')
  const { villageDocument } = await import('../src/village-document.ts')
  const doc = villageDocument()
  expect(doc.scenes[0]!.duration).toBe(villageDuration)
  const props = doc.scenes[0]!.layers[0]!.props as unknown as { actors: import('../src/rig/scene.ts').Actor[] }
  expect(props.actors.map(actor => actor.look.kind)).toEqual(['minecraft', 'roblox', 'roblox', 'roblox'])
  for (const actor of props.actors) for (const cue of actor.cues) expect(() => sample(cue.play, 0, actor.clips)).not.toThrow()
  expect(villageState(0).crystal).toBe(1)
  expect(villageState(12000).crystal).toBeLessThan(.05)
  expect(villageState(21000).steps).toBe(4)
  expect(villageState(27000).steps).toBe(6)
  expect(villageState(31000).crystal).toBeCloseTo(1)
  expect(villageCaption(0)).toContain('menos yo')
  expect(villageCaption(30000)).toContain('salvar mi pueblo')
  const middle = villageState(22000)
  villageState(31000)
  expect(villageState(22000)).toEqual(middle)
})

test('3D scene sampling supports elevation, lens animation and hard cuts', async () => {
  const { sampleActorPath, sampleShot, sampleCaption } = await import('../src/rig/scene.ts')
  const actor: import('../src/rig/scene.ts').Actor = { id:'a', look:{kind:'minecraft'}, cues:[], path:[{at:0,x:0},{at:1000,x:4,z:2,y:6,yaw:90}] }
  expect(sampleActorPath(actor,500)).toEqual({x:2,y:3,z:1,yaw:45})
  const shots: import('../src/rig/scene.ts').Shot[] = [{at:0,from:[0,4,20],to:[0,3,0],fov:32},{at:1000,from:[4,4,20],to:[0,3,0],fov:40},{at:2000,from:[0,8,30],to:[0,3,0],fov:50,cut:true}]
  expect(sampleShot(shots,500).fov).toBe(36)
  expect(sampleShot(shots,1999).from).toEqual([4,4,20])
  expect(sampleShot(shots,2000).from).toEqual([0,8,30])
  expect(sampleShot([],0).from.every(Number.isFinite)).toBe(true)
  expect(sampleCaption([{at:0,text:'First'},{at:1000,text:''}],1500)).toBe('')
})

test('reactive poses can be sampled without cloning Vue proxies', async () => {
  const { reactive } = await import('vue')
  const pinned = reactive({ pins: { armR: [1,2,3] as [number,number,number] } })
  const frame = toFrame(pinned)
  expect(frame.pins.armR).toEqual([1,2,3])
  frame.pins.armR![0] = 9
  expect(pinned.pins.armR[0]).toBe(1)
})

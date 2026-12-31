import * as THREE from 'three'
import { chains, limbs, type Frame, type Limb } from './pose.ts'
import { minecraft, PIXEL, sampleSkin, type MinecraftBody } from './minecraft.ts'
import { roblox, type RobloxBody } from './roblox.ts'
import { samplePreset } from './clip.ts'

export type Look =
  | ({ kind: 'minecraft'; /** PNG as a data URL. */ skin?: string } & MinecraftBody)
  | ({ kind: 'roblox'; /** Classic 585×559 templates as data URLs. */ shirt?: string; pants?: string } & RobloxBody)

function picture(source: string) {
  if (!/^data:image\/png;base64,/i.test(source)) return Promise.reject(new Error('Character textures must be embedded PNG data URLs'))
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The image could not be read'))
    image.src = source
  })
}

function sword() {
  const group = new THREE.Group()
  const box = (size: [number, number, number], y: number, color: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ color, roughness: .4 }))
    mesh.position.y = y; mesh.castShadow = true; group.add(mesh)
  }
  box([.16, .6, .16], 0, '#6b4a2b'); box([.8, .16, .2], .35, '#2b8f8a'); box([.28, 2, .1], 1.4, '#4fe3d6'); box([.1, 2, .12], 1.4, '#c9fffa')
  group.rotation.x = Math.PI / 2
  group.visible = false
  return group
}

type Model = ReturnType<typeof minecraft> | ReturnType<typeof roblox>

export class Character {
  readonly object = new THREE.Group()
  readonly skeleton
  readonly meshes: THREE.Mesh[]
  /** Arm yaw that closes the hands. Bodies differ in shoulder width, so one angle cannot fit them all. */
  readonly reach: number
  private readonly sword = sword()
  private readonly corners: Array<{ mesh: THREE.Mesh; points: THREE.Vector3[]; skinned: boolean; ids: number[] }>

  constructor(readonly look: Look, private readonly model: Model) {
    this.skeleton = model.skeleton
    this.object.add(this.skeleton.object)
    if ('follow' in model) { this.object.add(model.object); this.meshes = model.parts } else { this.meshes = model.base; this.object.add(...model.base, ...model.layers) }
    this.corners = this.meshes.map(mesh => {
      const position = mesh.geometry.attributes.position!, skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh
      if (skinned) return { mesh, points: [], skinned, ids: Array.from({ length: position.count }, (_, i) => i) }
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      return { mesh, skinned, ids: [], points: Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)) }
    })
    const hand = this.skeleton.tips.armR
    this.sword.position.set(0, look.kind === 'minecraft' ? PIXEL : .3, .15)
    hand.add(this.sword)
    this.reach = this.fitHands()
  }

  static async load(look: Look) {
    if (look.kind === 'minecraft') return new Character(look, minecraft(look.skin ? await picture(look.skin) : sampleSkin(), look))
    const [shirt, pants] = await Promise.all([look.shirt, look.pants].map(source => source ? picture(source) : undefined))
    return new Character(look, roblox(look, { ...(shirt && { shirt }), ...(pants && { pants }) }))
  }

  private fitHands() {
    const { armR, armL } = this.skeleton.tips
    const width = this.look.kind === 'minecraft' ? (this.model as ReturnType<typeof minecraft>).slim ? 3 * PIXEL : 4 * PIXEL
      : new THREE.Box3().setFromObject((this.model as ReturnType<typeof roblox>).rig.parts[this.skeleton.jointed('armR') ? 'RightHand' : 'Right Arm']!).getSize(new THREE.Vector3()).x
    let low = 0, high = 1.3
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2
      this.skeleton.pose(samplePreset('clap', 0, middle))
      if (this.skeleton.place(armL).x - this.skeleton.place(armR).x > width) low = middle; else high = middle
    }
    return high
  }

  /** Lowest point of the body in its own space. */
  lowest() {
    this.update()
    const inverse = this.object.matrixWorld.clone().invert(), point = new THREE.Vector3()
    let y = Infinity
    for (const { mesh, points, skinned, ids } of this.corners) {
      if (skinned) for (const id of ids) y = Math.min(y, (mesh as THREE.SkinnedMesh).getVertexPosition(id, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse).y)
      else for (const corner of points) y = Math.min(y, point.copy(corner).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse).y)
    }
    return y
  }

  /** Copies the bones to the mesh after they were moved directly. */
  follow() { if ('follow' in this.model) this.model.follow(); this.update() }

  // Skinned meshes refresh their binding only in updateMatrixWorld.
  private update() { this.object.updateWorldMatrix(true, false); this.object.updateMatrixWorld(true) }

  /** Stands the body `clearance` above the floor. */
  ground(clearance = 0) {
    this.follow()
    this.skeleton.bones.root!.position.y += clearance - this.lowest()
    this.follow()
  }

  pose(frame: Frame, { prop }: { prop?: string } = {}) {
    this.skeleton.pose(frame)
    this.ground(frame.move[1])
    for (const limb of limbs) if (frame.pins[limb]) this.hold(limb, frame.pins[limb]!)
    if (limbs.some(limb => frame.pins[limb])) this.follow()
    this.sword.visible = prop === 'sword'
  }

  hold(limb: Limb, place: readonly [number, number, number]) { return this.skeleton.reach(limb, new THREE.Vector3(...place)) }
  handlePlace(limb: Limb) { return this.skeleton.place(this.skeleton.handle(limb)) }
  /** Joint that owns the end of a limb. */
  endOf(limb: Limb) { return this.skeleton.jointed(limb) ? chains[limb].end : limb }

  dispose() {
    this.object.removeFromParent()
    this.sword.traverse(item => { if (item instanceof THREE.Mesh) { item.geometry.dispose(); (item.material as THREE.Material).dispose() } })
    this.model.dispose()
  }
}

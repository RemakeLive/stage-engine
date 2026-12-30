import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { Character, chains, clampJoint, createWorld, limbs, SkeletonView, toFrame, type Frame, type Joint, type Limb, type Look, type Pose, type Vec3 } from './rig/index.ts'

export type Tool = 'rotate' | 'move'
interface Events { pick: (joint: Joint) => void; pose: (pose: Pose) => void; commit: () => void }

/** Hand, foot or hip that the move tool drags for a joint. */
export function handleOf(joint: Joint): Limb | 'root' | undefined {
  if (joint === 'root') return 'root'
  return limbs.find(limb => joint === limb || joint === chains[limb].lower || joint === chains[limb].end)
}

export function createViewport(canvas: HTMLCanvasElement, events: Events) {
  const world = createWorld(canvas)
  const { camera, scene } = world
  camera.position.set(6, 5, 15)
  const orbit = new OrbitControls(camera, canvas)
  orbit.target.set(0, 2.6, 0); orbit.maxPolarAngle = 1.62; orbit.minDistance = 5; orbit.maxDistance = 45
  const gizmo = new TransformControls(camera, canvas)
  gizmo.setSize(.8)
  const target = new THREE.Object3D()
  scene.add(target, gizmo.getHelper())

  let character: Character | undefined, view: SkeletonView | undefined
  let others: Character[] = []
  let pose: Pose = {}, joint: Joint = 'armR', tool: Tool = 'rotate', bones = true, playing = false, request = 0, loads = 0, shown = 0
  let feet: Array<[Limb, THREE.Vector3]> = []

  const render = () => {
    if (request) return
    request = requestAnimationFrame(() => {
      request = 0
      if (view) { view.object.visible = bones; view.update(joint) }
      world.render()
    })
  }
  orbit.addEventListener('change', render)
  gizmo.addEventListener('change', render)

  function attach() {
    gizmo.detach()
    if (!character || !bones || playing) return render()
    const bone = character.skeleton.bones[joint], handle = handleOf(joint)
    if (tool === 'rotate' && bone) { gizmo.setMode('rotate'); gizmo.setSpace('local'); gizmo.attach(bone) }
    else if (tool === 'move' && handle) { place(); gizmo.setMode('translate'); gizmo.setSpace('world'); gizmo.attach(target) }
    render()
  }
  function place() {
    const handle = handleOf(joint)
    if (!character || !handle) return
    const item = handle === 'root' ? character.skeleton.bones.root! : character.skeleton.handle(handle)
    item.getWorldPosition(target.position)
  }
  const local = () => character!.object.worldToLocal(target.position.clone())
  const read = (...names: Joint[]) => {
    const joints = { ...pose.joints }
    for (const name of names) if (character!.skeleton.has(name)) joints[name] = character!.skeleton.angles(name)
    return joints
  }
  const legs = limbs.filter(limb => limb.startsWith('leg'))

  gizmo.addEventListener('dragging-changed', ({ value }) => {
    orbit.enabled = !value
    if (value && character) feet = legs.map(limb => [limb, character!.handlePlace(limb)])
    else if (!value) { attach(); events.commit() }
  })
  gizmo.addEventListener('objectChange', () => {
    if (!character) return
    const { skeleton } = character, handle = handleOf(joint)
    if (tool === 'rotate') pose = { ...pose, joints: { ...pose.joints, [joint]: clampJoint(joint, skeleton.angles(joint)) } }
    else if (handle === 'root') {
      // The hips move and the feet stay: both knees are solved and saved as angles.
      const to = local()
      skeleton.bones.root!.position.copy(to)
      for (const [limb, at] of feet) skeleton.reach(limb, at, { clamp: true })
      const joints = read(...legs.flatMap(limb => [limb, chains[limb].lower, chains[limb].end]))
      character.follow()
      pose = { ...pose, joints, move: [to.x, Math.max(0, character.lowest()), to.z] }
    } else if (handle) {
      const to = local()
      if (handle.startsWith('leg')) to.y = Math.max(to.y, skeleton.jointed(handle) ? skeleton.hip * .12 : 0)
      skeleton.reach(handle, to, { clamp: true })
      const { lower, end } = chains[handle]
      pose = { ...pose, joints: read(handle, lower, end) }
      if (pose.pins?.[handle]) pose.pins = { ...pose.pins, [handle]: character.handlePlace(handle).toArray() as Vec3 }
    }
    character.pose(toFrame(pose))
    events.pose(pose)
    render()
  })

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2()
  let down: [number, number] | undefined
  const onDown = (event: PointerEvent) => { down = gizmo.axis ? undefined : [event.clientX, event.clientY] }
  const onUp = (event: PointerEvent) => {
    if (!down || !character || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4) return
    const box = canvas.getBoundingClientRect()
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2)
    ray.setFromCamera(pointer, camera)
    const dot = bones && view ? ray.intersectObjects([...view.dots.values()])[0] : undefined
    if (dot) return events.pick(dot.object.userData.joint)
    const hit = ray.intersectObjects(character.meshes, false)[0]
    if (!hit) return
    // The part under the pointer belongs to the bone segment that passes closest.
    let best: Joint = 'torso', distance = Infinity
    const from = new THREE.Vector3(), to = new THREE.Vector3(), near = new THREE.Vector3()
    const skeleton = character.skeleton
    const ends = (name: Joint) => name === 'torso' ? skeleton.bones.head! : limbs.map(limb => character!.endOf(limb) === name ? skeleton.tips[limb] : limb === name ? skeleton.bones[chains[limb].lower]! : chains[limb].lower === name ? skeleton.bones[chains[limb].end]! : undefined).find(Boolean)
    for (const name of Object.keys(skeleton.bones) as Joint[]) {
      if (name === 'root') continue
      skeleton.bones[name]!.getWorldPosition(from)
      const end = ends(name)
      if (end) end.getWorldPosition(to); else to.copy(from).y += 1
      const gap = new THREE.Line3(from, to).closestPointToPoint(hit.point, true, near).distanceTo(hit.point)
      if (gap < distance) { distance = gap; best = name }
    }
    events.pick(best)
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)

  const resizer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas
    if (clientWidth && clientHeight) { world.resize(clientWidth, clientHeight, Math.min(2, devicePixelRatio)); render() }
  })
  resizer.observe(canvas)

  return {
    get character() { return character },
    /** Replaces the characters. Only the first one is edited; the rest copy its animation. */
    async load(look: Look, copies: Look[] = []) {
      const load = ++loads
      const next = await Promise.all([look, ...copies].map(item => Character.load(item)))
      if (load !== loads) { for (const item of next) item.dispose(); return false }
      gizmo.detach(); view?.dispose(); character?.dispose(); for (const item of others) item.dispose()
      ;[character, ...others] = next as [Character, ...Character[]]
      view = new SkeletonView(character)
      scene.add(...next.map(item => item.object), view.object)
      next.forEach((item, i) => item.object.position.set(copies.length ? (i - copies.length / 2) * 4.6 : 0, 0, 0))
      if (copies.length !== shown) { orbit.target.set(0, 2.6, 0); camera.position.set(...(copies.length ? [3, 6, 31] : [6, 5, 15]) as Vec3); shown = copies.length }
      orbit.update()
      return true
    },
    show(frame: (reach: number) => Frame, edit: Pose, prop?: string) {
      pose = edit
      for (const item of character ? [character, ...others] : []) item.pose(frame(item.reach), { prop })
      if (tool === 'move' && !gizmo.dragging) place()
      render()
    },
    set(next: { joint?: Joint; tool?: Tool; bones?: boolean; playing?: boolean }) {
      ;({ joint = joint, tool = tool, bones = bones, playing = playing } = next)
      attach()
    },
    /** Turns the elbow or knee around the line from the shoulder or hip to the hand or foot. */
    swivel(limb: Limb, angle: number) {
      if (!character) return pose
      character.skeleton.reach(limb, character.handlePlace(limb), { swivel: angle })
      return { ...pose, joints: read(limb, chains[limb].lower, chains[limb].end) }
    },
    dispose() {
      loads++
      cancelAnimationFrame(request); resizer.disconnect(); gizmo.detach(); gizmo.dispose(); orbit.dispose(); view?.dispose(); character?.dispose()
      for (const item of others) item.dispose()
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp)
      world.dispose()
    },
  }
}

import { instanceId } from './primitive-batches.ts'
import { createOutdoorPass } from './outdoor-pass.ts'
import { validateOutdoors } from './outdoors.ts'
import {createShaderPass,type ShaderPack} from './shader-pack.ts'
import {createTerrain, type TerrainOptions} from './terrain.ts'
import { applyVoxelStyle, type RenderStyle } from './voxel-shader.ts'
import { createAtmosphere, sampleAtmosphere, type Atmosphere, type AtmosphereKey } from './atmosphere.ts'
import * as THREE from 'three'
import { createCompositor, type SceneObject } from './compositor.ts'
export type { SceneObject } from './compositor.ts'
import { createCinematicEnvironment } from './cinematic-environment.ts'
import { createCinematicEffects } from './cinematic-effects.ts'
import { createVillage } from './village.ts'
import { sampleCues, type Clip, type Cue } from './clip.ts'
import { Character, type Look } from './character.ts'
import { limbs, parents, toFrame, type Joint, type Vec3 } from './pose.ts'
import { presets, type PresetName } from './presets.ts'
import { aimGaze, applyGaze, sampleGaze, type Gaze } from './gaze.ts'
import { createStorm, sampleStorm, validateStorm, type StormOptions } from './storm.ts'
import { createPhysicsWorld } from './physics.ts'

export interface Actor {
  id: string
  look: Look
  cues: Cue[]
  clips?: Record<string, Clip>
  /** Optional standing body height in world units; absent preserves the legacy rig scale. */
  height?: number
  /** Places over time, in ms; y is elevation above the floor. The actor turns to `yaw` degrees; 0 faces the camera. */
  path?: Array<{ at: number; x: number; z?: number; y?: number; yaw?: number }>
  /** Head tracking toward a point, object or actor. Applied after cue poses. */
  gaze?: Gaze
}
export interface Shot { at: number; from: Vec3; to: Vec3; fov?: number; /** Hard cut into this key. */ cut?: boolean }
export interface Lighting { exposure?: number; fill?: number; fog?: number }
export interface SceneOptions {
  actors: Actor[]; shots: Shot[]; background?: string; skeleton?: boolean
  environment?: 'village' | 'cinematic'; lighting?: Lighting; objects?: SceneObject[]
  shaderPack?: ShaderPack; terrain?: TerrainOptions; renderStyle?: RenderStyle; atmosphere?: Atmosphere; atmosphereKeys?: AtmosphereKey[]
  captions?: Array<{ at: number; text: string }>
  vfx?: { weather?: number; portalStrength?: number }
  /** Standalone storm / hurricane effect. Works outside the cinematic room. */
  storm?: StormOptions
}
const defaultShot: Shot = { at: 0, from: [0, 4.8, 25], to: [0, 3, 0], fov: 32 }
export function sampleActorPath(actor: Actor, time: number) {
  const [x,y,z,yaw] = between(actor.path?.length ? actor.path : [{ at: 0, x: 0 }], time, row => [row.x, row.y ?? 0, row.z ?? 0, row.yaw ?? 0])
  return { x:x!, y:y!, z:z!, yaw:yaw! }
}
export function sampleShot(shots: Shot[], time: number) {
  const [x,y,z,a,b,c,fov] = between(shots.length ? shots : [defaultShot], time, row => [...row.from, ...row.to, row.fov ?? 32], ease, row => row.cut === true)
  return { from: [x!,y!,z!] as Vec3, to: [a!,b!,c!] as Vec3, fov: Math.max(10, Math.min(100, fov!)) }
}
export function sampleCaption(captions: SceneOptions['captions'], time: number) {
  return captions?.findLast(caption => caption.at <= time)?.text ?? ''
}

const ease = (value: number) => value * value * (3 - 2 * value)
function between<T extends { at: number }>(rows: T[], time: number, read: (row: T) => number[], curve = (value: number) => value, cut: (row: T) => boolean = () => false) {
  let i = 0
  while (i < rows.length - 1 && rows[i + 1]!.at <= time) i++
  const a = rows[i]!, b = rows[i + 1]
  const from = read(a)
  if (!b || time <= a.at || cut(b)) return from
  const amount = curve((time - a.at) / (b.at - a.at)), to = read(b)
  return from.map((value, n) => value + (to[n]! - value) * amount)
}

/** Joints and bones drawn over the body. */
export class SkeletonView {
  readonly object = new THREE.Group()
  readonly dots = new Map<Joint, THREE.Mesh>()
  private readonly lines: THREE.LineSegments
  private readonly pairs: Array<[THREE.Object3D, THREE.Object3D]> = []
  private readonly sphere = new THREE.SphereGeometry(.13, 16, 12)

  constructor(readonly character: Character) {
    const { bones, tips } = character.skeleton
    for (const joint of Object.keys(bones) as Joint[]) {
      const dot = new THREE.Mesh(this.sphere, new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }))
      dot.renderOrder = 11; dot.userData.joint = joint
      this.dots.set(joint, dot); this.object.add(dot)
      const parent = parents[joint]
      if (parent) this.pairs.push([bones[parent]!, bones[joint]!])
    }
    for (const limb of limbs) this.pairs.push([bones[character.endOf(limb)]!, tips[limb]])
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pairs.length * 6), 3))
    this.lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#ff8a70', depthTest: false, transparent: true }))
    this.lines.renderOrder = 10; this.lines.frustumCulled = false
    this.object.add(this.lines)
  }

  update(selected?: Joint) {
    const position = this.lines.geometry.attributes.position as THREE.BufferAttribute, point = new THREE.Vector3()
    this.pairs.flat().forEach((item, i) => position.setXYZ(i, ...item.getWorldPosition(point).toArray()))
    position.needsUpdate = true
    for (const [joint, dot] of this.dots) {
      this.character.skeleton.bones[joint]!.getWorldPosition(dot.position)
      ;(dot.material as THREE.MeshBasicMaterial).color.set(joint === selected ? '#ff5c38' : '#ffffff')
      dot.scale.setScalar(joint === selected ? 1.5 : 1)
    }
  }

  dispose() {
    this.object.removeFromParent(); this.sphere.dispose(); this.lines.geometry.dispose(); (this.lines.material as THREE.Material).dispose()
    for (const dot of this.dots.values()) (dot.material as THREE.Material).dispose()
  }
}

export function createWorld(canvas: HTMLCanvasElement, background = '#cfe0ea') {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(background)
  scene.fog = new THREE.Fog(background, 32, 70)
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, .1, 200)
  const sun = new THREE.DirectionalLight('#fff3dc', 2.6)
  sun.position.set(-7, 15, 11); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 13, bottom: -13, near: 1, far: 50 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .02
  const tile = document.createElement('canvas')
  tile.width = tile.height = 2
  const draw = tile.getContext('2d')!
  draw.fillStyle = '#a9bfa0'; draw.fillRect(0, 0, 2, 2); draw.fillStyle = '#9fb696'; draw.fillRect(0, 0, 1, 1); draw.fillRect(1, 1, 1, 1)
  const map = new THREE.CanvasTexture(tile)
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(35, 35); map.magFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map, roughness: 1 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  scene.add(new THREE.HemisphereLight('#ffffff', '#93a58f', 2.1), sun, floor)
  return {
    renderer, scene, camera, floor, sun,
    resize(width: number, height: number, ratio = 1) { renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix() },
    render() { renderer.render(scene, camera) },
    dispose() { map.dispose(); floor.geometry.dispose(); floor.material.dispose(); sun.shadow.dispose(); renderer.dispose() },
  }
}

// Cache only the fixed directional light of a plain scene. Track actual
// caster state after sync so in-place edits, hierarchy changes and seeks
// cannot reuse the previous map. Dynamic environments stay on Three's path.
function staticShadows({ sun, camera }: ReturnType<typeof createWorld>, group: THREE.Group) {
  const shadow = sun.shadow
  const position = new THREE.Vector3()
  const target = new THREE.Vector3()
  const projection = new THREE.Matrix4()
  const size = new THREE.Vector2()
  const casters: Array<{
    mesh: THREE.Mesh
    matrix: THREE.Matrix4
    instanceVersion?: number
    geometry: THREE.BufferGeometry
    material: THREE.Material
    side: THREE.Side
    transparent: boolean
    opacity: number
  }> = []
  let index = 0, dirty = true, supported = true, layers = 0

  function check(node: THREE.Object3D) {
    if (!node.castShadow || !(node instanceof THREE.Mesh)) return
    // Our own batches bump instanceMatrix.version on a matrix or count change.
    // Untracked GLB instances may mutate independently of the authoring state.
    const batch = node instanceof THREE.InstancedMesh
    if (node instanceof THREE.SkinnedMesh || (batch && !instanceId(node, 0)) || Array.isArray(node.material)) {
      supported = false
      return
    }
    const instanceVersion = batch ? node.instanceMatrix.version : undefined
    const previous = casters[index]
    if (!previous || previous.instanceVersion !== instanceVersion || previous.mesh !== node || previous.geometry !== node.geometry ||
        previous.material !== node.material || previous.side !== node.material.side ||
        previous.transparent !== node.material.transparent || previous.opacity !== node.material.opacity) {
      casters[index] = {
        mesh: node, matrix: node.matrixWorld.clone(), instanceVersion, geometry: node.geometry,
        material: node.material, side: node.material.side,
        transparent: node.material.transparent, opacity: node.material.opacity,
      }
      dirty = true
    } else if (!previous.matrix.equals(node.matrixWorld)) {
      previous.matrix.copy(node.matrixWorld)
      dirty = true
    }
    index++
  }

  return (objects: SceneObject[]) => {
    if (objects.some(item => item.animation?.enabled || item.voxel)) {
      shadow.autoUpdate = true
      casters.length = 0
      return
    }
    dirty = shadow.autoUpdate || !shadow.map || !position.equals(sun.position) ||
      !target.equals(sun.target.position) || !projection.equals(shadow.camera.projectionMatrix) ||
      !size.equals(shadow.mapSize) || layers !== camera.layers.mask
    supported = true
    index = 0
    group.updateMatrixWorld()
    group.traverseVisible(check)
    if (index !== casters.length) dirty = true
    casters.length = index
    shadow.autoUpdate = !supported
    if (dirty) {
      shadow.needsUpdate = true
      position.copy(sun.position)
      target.copy(sun.target.position)
      projection.copy(shadow.camera.projectionMatrix)
      size.copy(shadow.mapSize)
      layers = camera.layers.mask
    }
  }
}

/** Every actor, path and camera at an absolute time. An injected editor world is owned and disposed by this show. */
export async function createShow(canvas: HTMLCanvasElement, { actors, shots, background, skeleton = false, environment, lighting, objects = [], vfx, atmosphere, atmosphereKeys, renderStyle, terrain, shaderPack, storm }: SceneOptions, editorWorld?: ReturnType<typeof createWorld>) {
  const cast: Array<{ actor: Actor; character: Character; nativeHeight: number }> = []
  // A failed asset must release any previously loaded actor.
  try {
    if (atmosphere?.outdoors !== undefined) validateOutdoors(atmosphere.outdoors,objects)
    if (storm !== undefined) validateStorm(storm)
    for (const actor of actors) {
      const character=await Character.load(actor.look)
      // Measure the neutral, unscaled body, not accessories or posed arms.
      character.pose(toFrame({}))
      const bounds=new THREE.Box3()
      for(const mesh of character.meshes)bounds.union(new THREE.Box3().setFromObject(mesh,true))
      const nativeHeight=actor.look.kind==='minecraft'?5:bounds.max.y-bounds.min.y
      cast.push({actor,character,nativeHeight:Number.isFinite(nativeHeight)&&nativeHeight>0?nativeHeight:5})
    }
  }
  catch (error) { editorWorld?.dispose(); for (const { character } of cast) character.dispose(); throw error }
  let world: ReturnType<typeof createWorld>
  try { world = editorWorld ?? createWorld(canvas, background) }
  catch (error) { for (const { character } of cast) character.dispose(); throw error }
  const owned: Array<() => void> = []
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    try { for (const release of owned.reverse()) release() }
    finally {
      for (const { character } of cast) character.dispose()
      world.dispose()
      // The player remounts a fresh canvas on prop edits. Don't let retired
      // contexts evict the live Studio viewport, which reuses its own canvas.
      if (!editorWorld) world.renderer.forceContextLoss()
    }
  }
  try {
    const village = environment === 'village' ? createVillage(world.scene) : undefined
    if (village) owned.push(village.dispose)
    const cinematic = environment === 'cinematic' ? createCinematicEnvironment(world.scene) : undefined
    if (cinematic) owned.push(cinematic.dispose)
    const effects = environment === 'cinematic' ? createCinematicEffects(world.scene) : undefined
    if (effects) owned.push(effects.dispose)
    if (cinematic) {
      world.floor.visible = false
      world.renderer.toneMapping = THREE.ACESFilmicToneMapping
    }
    const climate = !cinematic ? atmosphere?.outdoors : undefined
    const sky = !cinematic && !climate && (atmosphere || atmosphereKeys) ? createAtmosphere(world.scene) : undefined
    if (sky) owned.push(sky.dispose)
    const generated=terrain?createTerrain(world.scene,terrain):undefined
    if(generated){owned.push(generated.dispose);world.floor.visible=false;world.camera.far=Math.max(200,terrain!.size*2);world.camera.updateProjectionMatrix()}
    const pass=shaderPack?createShaderPass(world.renderer,shaderPack):undefined
    if(pass)owned.push(pass.dispose)
    const primitives = createCompositor(world.scene)
    owned.push(primitives.dispose)
    await primitives.loadModels(objects)
    const weather = storm ? createStorm(world.scene) : undefined
    if (weather) owned.push(weather.dispose)
    let physics: ReturnType<typeof createPhysicsWorld> | undefined
    const outdoors = climate && createOutdoorPass(world,climate,({object,material})=>{
      const surface=primitives.modelMaterials(object)?.surface(material)
      if(!surface)throw Error('Missing environment surface')
      return surface
    })
    if (outdoors) owned.push(outdoors.dispose)
    for (const { actor, character } of cast) character.object.userData.stageObjectId = actor.id
    const updateShadows = !cast.length && !environment && !terrain && !outdoors && !shaderPack && !storm && renderStyle !== 'voxel'
      && !objects.some(item => item.animation?.enabled || item.life || item.physics?.body === 'dynamic')
      ? staticShadows(world, primitives.group) : undefined
    const raycaster = new THREE.Raycaster()
    const views: SkeletonView[] = []
    if (skeleton) for (const { character } of cast) { const view = new SkeletonView(character); views.push(view); owned.push(() => view.dispose()) }
    for (const { character } of cast) world.scene.add(character.object)
    for (const view of views) world.scene.add(view.object)
    const hemi = world.scene.children.find(item => item instanceof THREE.HemisphereLight) as THREE.HemisphereLight
    const baseFill = hemi.intensity
    const fog = world.scene.fog instanceof THREE.Fog ? world.scene.fog : undefined
    const fogNear = fog?.near ?? 32, fogFar = fog?.far ?? 70
    return {
      resize: world.resize,
      modelMaterials: primitives.modelMaterials,
      modelAnimations: primitives.modelAnimations,
      pick(x: number, y: number) {
        raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), world.camera)
        // Skinned bounds are cached by Three; refresh for the current pose before raycasting.
        for (const { character } of cast) for (const mesh of character.meshes) if (mesh instanceof THREE.SkinnedMesh) mesh.computeBoundingSphere()
        for (const hit of raycaster.intersectObjects([...cast.map(({character})=>character.object), primitives.group], true)) {
          if (outdoors?.isDome(hit.object)) continue
          let parent: THREE.Object3D | null = hit.object, id = instanceId(hit.object, hit.instanceId), hidden = false
          while (parent) {
            if (!parent.visible) { hidden = true; break }
            if (!id && typeof parent.userData.stageObjectId === 'string') id = parent.userData.stageObjectId
            parent=parent.parent
          }
          if (!hidden && id) return id
        }
        return undefined
      },
      draw(time: number, editorView?: ReturnType<typeof sampleShot>) {
        const stormSample = sampleStorm(storm, time)
        weather?.draw(stormSample)
        if (!physics && objects.some(item => item.physics)) physics = createPhysicsWorld(storm)
        const physicsPose = physics?.sample(objects, time)
        for (const { actor, character, nativeHeight } of cast) {
          character.object.scale.setScalar((actor.height??nativeHeight)/nativeHeight)
          const { frame, active } = sampleCues(actor.cues, time, actor.clips, character.reach)
          const place = sampleActorPath(actor,time)
          const gaze = sampleGaze(actor, time, actors, objects, physicsPose)
          const aimed = aimGaze(frame, place, actor.height ?? nativeHeight, gaze.target, gaze.strength)
          character.object.position.set(place.x, place.y, place.z)
          character.object.rotation.y = (place.yaw + aimed.bodyYaw) * Math.PI / 180
          character.pose(aimed.frame, { prop: active && (actor.clips?.[active.play] ?? presets[active.play as PresetName]).prop })
        }
        for (const view of views) view.update()
        const shot = editorView ?? sampleShot(shots,time)
        world.camera.position.set(...shot.from)
        world.camera.lookAt(...shot.to)
        if (world.camera.fov !== shot.fov) { world.camera.fov = shot.fov; world.camera.updateProjectionMatrix() }
        hemi.intensity = baseFill
        if (fog) { fog.near=fogNear; fog.far=fogFar }
        village?.draw(time); cinematic?.draw(time); effects?.draw(time, vfx)
        const look = sky || outdoors ? sampleAtmosphere({...(background?{sky:background,horizon:background,fogColor:background}:{}),...atmosphere},atmosphereKeys??[],time) : undefined
        if (look) {
          sky?.draw(look,world.camera);world.floor.visible=!generated&&look.floor;world.sun.color.set(look.sunColor);world.sun.intensity=look.sunPower
          if(fog){fog.color.set(look.fogColor);fog.near=look.fogNear;fog.far=Math.max(look.fogNear+.1,look.fogFar)}
        }
        primitives.sync(objects,time,physicsPose)
        updateShadows?.(objects)
        if(renderStyle==='voxel'){applyVoxelStyle(world.scene);world.renderer.shadowMap.type=THREE.PCFShadowMap;world.renderer.toneMapping=THREE.ACESFilmicToneMapping}
        if (!cinematic && renderStyle!=='voxel') world.renderer.toneMapping = lighting?.exposure === undefined || lighting.exposure === 1 ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
        world.renderer.toneMappingExposure = lighting?.exposure ?? 1
        hemi.intensity *= lighting?.fill ?? 1
        if (fog) { const factor=lighting?.fog ?? 1; fog.near *= factor; fog.far *= factor }
        const render = () => pass ? pass.render(world.scene,world.camera,time) : world.render()
        if (outdoors && look) outdoors.draw(time,look,hemi,render)
        else render()
      },
      dispose,
    }
  } catch (error) { dispose(); throw error }
}
